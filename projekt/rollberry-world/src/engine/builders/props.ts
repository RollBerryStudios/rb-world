import * as THREE from 'three';
import { bouquetGeo } from './furniture_extras';
import { armsAt, axeHead, bucketAt, horseshoe, leafCapital, sunDisc, oakCrest } from './furniture_parts';
import { candleGeo, foodGeo, helmGeo, pillowGeo, pot, quiltGeo, ropeCoilGeo, tongsGeo, tubeGeo, turnedGeo, wickerGeo } from './goods';
import { Bloom, Garment, anvilGeo, arrowBoardGeo, awningGeo, baleGeo, billetGeo, bloomGeo, charLogGeo, crowGeo, figurineGeo, gableGeo, haystackGeo, headstoneGeo, hedgeBlossomGeo, hullGeo, laundryGeo, moundGeo, netGeo, nicheArchGeo, noteGeo, oarGeo, picketGeo, poleGeo, railGeo, ringWallGeo, scareShirtGeo, skepGeo, spiralGeo, strawHatGeo, strawLitterGeo, strawTuftGeo, tentEndGeo, tentSideGeo, valanceGeo, wallStoneGeo, wheelCrossRing, flutedGeo, lobedBowlGeo, logGeo } from './outdoor_parts';
import { barrelAt, chalkboard, crateAt, lanternAt, onionBraid, plankBox, sackAt, stallGoods, wheelAt, shingleRow } from './outdoor_build';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropDef, RegionDef } from '../../data/types';
import type { BuildContext, SinkDetail } from './sink';
import { GeometrySink } from './sink';
import {
  Kit, GEO, b2mats, boxCol, circleCol, rotXZ, rngFor, pick, shade, mix, lp, rockGeo, menhirGeo, mossy, staveLatheGeo, WOOD, registerSurface, hashUnit, type B2Mats,
} from './b2_kit';

import { addFlame, addBees, flushFx, useJets, waterDisc, droplets } from './b2_fx';
import type { MaterialLibrary } from './materials';
import { animalGeometry } from '../animals/models';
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

// ───────────────────────────── Builder je Typ ─────────────────────────────

const BUILDERS: Record<string, Builder> = {
  fountain(p, e) {
    const f = frame(p, e, 2.6);
    const { k } = f;
    const S = e.b2.ashlarVC;
    const stone = '#d8d0c2';
    const oct = Math.PI / 8;
    const K = { keepColors: true } as const;
    // zwei Stufen aus Platten
    k.geo(turnedGeo([[0, -0.1], [3.08, -0.1], [3.08, 0.0], [3.05, 0.03], [3.05, 0.03], [2.6, 0.034], [2.6, 0.034], [2.6, 0.09], [2.6, 0.09], [0, 0.09]], 8, shade(stone, 0.84), 1, 0.1), S, 0, 0, 0, 1, 1, 1, { ...K, ry: oct, uvScale: 1.5 });
    // Beckenboden
    k.cylB(S, 2.35, 0.14, 0, 0.06, 0, { seg: 8, ry: oct, color: '#5f716e' });
    // Beckenwand aus 8 Feldern: Sockelleiste, Wand mit gerahmtem Relief, profilierter Rand
    const ri = 2.15;
    const ro = 2.5;
    const am = (ri + ro) / 2;
    const side = 2 * ro * Math.tan(oct) + 0.02;
    const algae = '#7f8a66';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const kk = k.at(Math.sin(a) * am, 0, Math.cos(a) * am, a);
      kk.boxB(S, side, 0.62, ro - ri, 0, 0.08, 0, { color: stone, uvScale: 1.4, sharp: true });
      kk.boxB(S, side + 0.05, 0.1, ro - ri + 0.1, 0, 0.08, 0.02, { color: shade(stone, 0.86), uvScale: 1.4 });
      for (const q of [-1, 1]) kk.boxB(S, side / 2 + 0.065, 0.1, ro - ri + 0.18, q * (side / 4 + 0.033), 0.69, 0.02, { color: shade(stone, 1.0 + 0.05 * (((i + q) % 3) / 2)), uvScale: 1.4 });
      kk.boxB(S, side + 0.06, 0.04, ro - ri + 0.09, 0, 0.65, 0.02, { color: shade(stone, 0.9), uvScale: 1.4 });
      // nasse, bemooste Innenseite an der Wasserlinie
      kk.boxB(S, side * 0.9, 0.2, 0.02, 0, 0.42, -(ro - ri) / 2 - 0.004, { color: algae, uvScale: 1.4, sharp: true });
      const zf = (ro - ri) / 2;
      for (const [x, y, w, h] of [[0, 0.21, side * 0.66, 0.03], [0, 0.585, side * 0.66, 0.03], [-side * 0.33, 0.21, 0.03, 0.405], [side * 0.33, 0.21, 0.03, 0.405]] as const) kk.boxB(S, w, h, 0.03, x, y, zf + 0.006, { color: shade(stone, 1.03) });
      if (i % 2) for (const x of [-0.42, 0, 0.42]) { kk.sphere(S, 0.05, 0.05, 0.022, x, 0.41, zf + 0.004, { color: shade(stone, 1.02), w: 12, h: 8 }); for (let q = 0; q < 6; q++) { const b = q * 1.047; kk.sphere(S, 0.058, 0.03, 0.02, x + Math.cos(b) * 0.085, 0.41 + Math.sin(b) * 0.085, zf + 0.002, { rz: b, color: shade(stone, 0.97), w: 8, h: 6 }); } }
      else kk.geo(oakCrest(), S, 0, 0.41, zf + 0.004, 0.36, 0.36, 1.6, { color: shade(stone, 1.03) });
      // Eckpfeiler mit Kugel
      const c = k.at(Math.sin(a + oct) * (ro + 0.02), 0, Math.cos(a + oct) * (ro + 0.02), a + oct);
      c.boxB(S, 0.25, 0.78, 0.22, 0, 0.05, 0, { color: shade(stone, 0.96) });
      c.boxB(S, 0.3, 0.06, 0.27, 0, 0.8, 0, { color: shade(stone, 1.04) });
      c.geo(turnedGeo([[0.05, 0], [0.04, 0.02], [0.075, 0.05], [0.088, 0.09], [0.075, 0.135], [0.03, 0.165], [0, 0.17]], 14, shade(stone, 1.02)), S, 0, 0.86, 0, 1, 1, 1, K);
    }
    // Säule: Sockel mit Wulst, kannelierter Schaft, Blattkapitell
    k.geo(turnedGeo([[0.6, 0], [0.6, 0.12], [0.6, 0.12], [0.52, 0.16], [0.55, 0.21], [0.52, 0.26], [0.42, 0.3], [0.42, 0.3]], 8, shade(stone, 0.92), 1, 0.2), S, 0, 0.18, 0, 1, 1, 1, { ...K, ry: oct, uvScale: 1.4 });
    k.geo(flutedGeo(0.33, 0.27, 0.62, 16, stone), S, 0, 0.47, 0, 1, 1, 1, { ...K, uvScale: 1.4 });
    leafCapital(k, S, 0.28, 0.22, 0, 1.06, 0, shade(stone, 1.0));
    // obere Schale
    k.geo(lobedBowlGeo(shade(stone, 1.02)), S, 0, 1.25, 0, 1, 1, 1, { ...K, uvScale: 1.2 });
    k.geo(turnedGeo([[0.2, 0], [0.2, 0.05], [0.13, 0.12], [0.12, 0.2], [0.17, 0.32], [0.18, 0.4], [0.13, 0.5], [0.11, 0.6], [0.16, 0.66], [0.2, 0.68], [0.2, 0.7], [0.1, 0.72]], 20, stone), S, 0, 1.45, 0, 1, 1, 1, K);
    // Eichel als Bekrönung: Fruchtbecher mit Schuppen, glatte Frucht
    k.geo(turnedGeo([[0.05, 0], [0.12, 0.03], [0.19, 0.09], [0.205, 0.15], [0.19, 0.18], [0.16, 0.185]], 20, shade(stone, 0.93)), S, 0, 2.14, 0, 1, 1, 1, K);
    for (let q = 0; q < 3; q++) for (let i = 0; i < 12; i++) { const b = ((i + q * 0.5) / 12) * Math.PI * 2, rr = 0.15 + q * 0.028; k.sphere(S, 0.032, 0.026, 0.02, Math.sin(b) * rr, 2.2 + q * 0.043, Math.cos(b) * rr, { ry: b, color: shade(stone, 0.98), w: 6, h: 5 }); }
    k.geo(turnedGeo([[0.165, 0], [0.172, 0.06], [0.16, 0.15], [0.12, 0.23], [0.05, 0.28], [0.02, 0.31], [0, 0.33]], 20, shade(stone, 1.06)), S, 0, 2.31, 0, 1, 1, 1, K);
    // Wasserspeier (Messing)
    const spouts: THREE.Vector3[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const kk = k.at(Math.sin(a) * 0.2, 1.98, Math.cos(a) * 0.2, a);
      // Löwenkopf mit Mähne, Rohr im Maul
      kk.geo(turnedGeo([[0.1, 0], [0.1, 0.015], [0.085, 0.03], [0, 0.035]], 18, '#9a7638'), e.b2.metal, 0, 0, -0.03, 1, 1, 1, { ...K, rx: Math.PI / 2 });
      for (let q = 0; q < 11; q++) { const b = q * 0.571; kk.sphere(e.b2.metal, 0.02, 0.036, 0.018, Math.sin(b) * 0.074, Math.cos(b) * 0.074, 0.012, { rz: -b, color: q % 2 ? '#b8904a' : '#a27c3c', w: 6, h: 5 }); }
      kk.sphere(e.b2.metal, 0.055, 0.058, 0.05, 0, 0.004, 0.025, { color: '#c09850', w: 12, h: 9 });
      kk.sphere(e.b2.metal, 0.03, 0.024, 0.03, 0, -0.014, 0.07, { color: '#c8a058', w: 9, h: 7 });
      for (const s of [-1, 1]) { kk.sphere(e.b2.metal, 0.008, 0.007, 0.006, s * 0.022, 0.018, 0.068, { color: '#4a3818', w: 6, h: 4 }); kk.sphere(e.b2.metal, 0.016, 0.016, 0.01, s * 0.045, 0.045, 0.03, { color: '#b08848', w: 7, h: 5 }); }
      kk.geo(turnedGeo([[0.02, 0], [0.018, 0.02], [0.018, 0.2], [0.024, 0.21], [0.024, 0.225], [0.014, 0.225], [0.014, 0.2]], 12, '#c8a058', 1), e.b2.metal, 0, -0.03, 0.055, 1, 1, 1, { ...K, rx: Math.PI / 2 - 0.25 });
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
    const awn = p.color ?? '#b03a2a';
    const cream = '#ece2c8';
    const post = WOOD.dark;
    // Pfosten auf Steinfüßen, Rähme und Kopfbänder
    for (const sx of [-1, 1]) {
      for (const [z, h] of [[0.95, 2.35], [-0.85, 2.7]] as const) {
        k.boxB(e.b2.rockVC, 0.2, 0.1, 0.2, sx * 1.42, -0.03, z, { color: '#b4ada0' });
        k.boxB(W, 0.11, h - 0.07, 0.11, sx * 1.42, 0.07, z, { color: post });
        k.rod(W, sx * 1.42, h - 0.42, z, sx * 1.08, h - 0.07, z, 0.07, { d: 0.05, color: post });
      }
      k.rod(W, sx * 1.42, 2.55, -0.95, sx * 1.42, 2.17, 1.05, 0.07, { color: post });
    }
    k.rod(W, -1.56, 2.3, 0.95, 1.56, 2.3, 0.95, 0.085, { color: post });
    k.rod(W, -1.56, 2.66, -0.85, 1.56, 2.66, -0.85, 0.085, { color: post });
    // Theke: Deckbretter, Bretterfront, Zwischenboden
    for (let i = 0; i < 4; i++) k.boxB(W, 3.0, 0.06, 0.21, 0, 0.89, 0.62 - 0.32 + i * 0.213, { color: shade(WOOD.light, 0.9 + (i % 3) * 0.07) });
    plankBox(e, k, 2.96, 0.8, 0.035, 0, 0.08, 1.0, WOOD.mid, 0, 4);
    for (const sx of [-1, 1]) { plankBox(e, k, 0.76, 0.8, 0.035, sx * 1.455, 0.08, 0.62, WOOD.mid, Math.PI / 2, 4); k.boxB(W, 0.07, 0.87, 0.07, sx * 1.45, 0.02, 1.0, { color: WOOD.dark }); }
    k.boxB(W, 2.86, 0.03, 0.7, 0, 0.35, 0.6, { color: WOOD.mid });
    surface(e, f, 0, 0.62, 1.45, 0.4, 0.95);
    k.geo(awningGeo(3.3, [-0.85, 2.72], [0.95, 2.36], 0.36, awn, cream, 9), e.b2.fabricVC, 0, 0, 0, 1, 1, 1, { keepColors: true, uvScale: 0.8 });
    const r = f.rnd;
    const v = (p.variant ?? 0) % 3;
    const dk = k.withDetail('detail');
    stallGoods(e, dk, v, 0.95, awn, cream, r);
    if (v === 0) for (let j = 0; j < 5; j++) onionBraid(e, dk, -1.18 + j * 0.2, 2.27, 0.9, j % 2 ? 'garlic' : 'onion', 6);
    if (v === 1) {
      // Tücher am Balken, eines über die Leine geschlagen
      for (const [i, x] of [-1.05, -0.4, 0.25].entries()) k.geo(laundryGeo('towel', 0.42, 0.6, ['#2a5a8a', '#c8a040', '#8a2a3a'][i], '#e8dcc0', i + 1), e.b2.fabricVC, x, 2.23, 0.86, 1, 1, 1, { keepColors: true });
    }
    // Lager hinten
    crateAt(e, k, -1.15, 0, -0.55, 0.6, 0.2);
    crateAt(e, k, -1.15, 0.6, -0.55, 0.5, -0.1);
    barrelAt(e, k, 1.15, 0, -0.5, { lid: true });
    sackAt(e, k, 0.62, 0, -0.5, '#c8b08a', 1.1, 0.95);
    // Hocker des Händlers
    k.cylB(W, 0.17, 0.04, 0.05, 0.42, -0.35, { color: WOOD.mid, seg: 14 });
    for (let i = 0; i < 3; i++) { const a = i * 2.09; k.rod(W, 0.05 + Math.sin(a) * 0.09, 0.42, -0.35 + Math.cos(a) * 0.09, 0.05 + Math.sin(a) * 0.17, 0, -0.35 + Math.cos(a) * 0.17, 0.02, { seg: 7, color: WOOD.dark }); }
    chalkboard(e, dk, -1.18, 1.55, 0.25, r);
    lanternAt(e, dk, e.mats.lanternGlass, 1.2, 2.27, 0.95, 0.72);
    col(e, f, 0, 0.6, 1.52, 0.45, 1.0);
    col(e, f, 0, -0.55, 1.5, 0.35, 1.0);
  },

  notice_board(p, e) {
    const f = frame(p, e, 0.8);
    const { k } = f;
    const W = e.W;
    for (const sx of [-1, 1]) {
      k.boxB(e.b2.rockVC, 0.24, 0.16, 0.24, sx * 0.8, -0.05, 0, { color: '#b4ada0' });
      k.boxB(W, 0.12, 2.1, 0.12, sx * 0.8, 0.1, 0, { color: WOOD.dark });
      k.rod(W, sx * 0.8, 1.86, 0, sx * 0.8, 2.12, 0.3, 0.06, { color: WOOD.dark });
      k.rod(W, sx * 0.8, 1.86, 0, sx * 0.8, 2.12, -0.3, 0.06, { color: WOOD.dark });
    }
    for (let i = 0; i < 5; i++) k.boxB(W, 1.5, 0.2, 0.035, 0, 0.86 + i * 0.205, 0.02, { color: shade(WOOD.mid, 0.9 + ((i * 2) % 3) * 0.08) });
    k.boxB(W, 1.76, 0.08, 0.1, 0, 0.8, 0.02, { color: WOOD.dark });
    k.boxB(W, 1.76, 0.08, 0.1, 0, 1.88, 0.02, { color: WOOD.dark });
    // Dächlein aus Schindeln in drei Lagen je Seite
    const r = f.rnd;
    for (const s of [-1, 1]) for (let row = 0; row < 3; row++) shingleRow(k, W, 1.0, 11, row, 0.21, 2.105 + row * 0.062, s * (0.36 - row * 0.127), s * 0.5, '#7a5a40', r);
    k.box(W, 2.02, 0.05, 0.075, 0, 2.285, 0, { color: WOOD.dark });
    // Aushänge: gewellte Blätter, mit Nägeln und Siegeln
    const notes: [number, number, number, number][] = [[-0.47, 1.48, 0.42, 0.5], [0.06, 1.52, 0.36, 0.42], [0.52, 1.38, 0.34, 0.5], [-0.35, 1.05, 0.5, 0.3], [0.2, 1.06, 0.28, 0.32]];
    notes.forEach(([x, y, w, h], i) => {
      const kk = k.at(x, y, 0.042 + i * 0.002, 0, 1, 0, (r() - 0.5) * 0.14);
      kk.geo(noteGeo(w, h, i), e.b2.paper, 0, 0, 0, 1, 1, 1, { uv: 'keep' });
      for (const sx of i % 2 ? [0] : [-1, 1]) kk.sphere(e.b2.metal, 0.011, 0.011, 0.007, sx * (w / 2 - 0.03), h / 2 - 0.025, 0.008, { color: '#5a5650', w: 6, h: 4 });
      if (i % 2 === 0) kk.sphere(e.b2.gloss, 0.024, 0.024, 0.006, w * 0.26, -h * 0.32, 0.012, { color: '#a8281e', w: 9, h: 5 });
    });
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
    const iron = '#34332f';
    k.boxB(e.b2.rockVC, 0.46, 0.24, 0.46, 0, -0.14, 0, { color: '#b4ada0' });
    k.boxB(e.b2.rockVC, 0.34, 0.16, 0.34, 0, 0.1, 0, { color: '#c8c2b6' });
    k.boxB(W, 0.15, 2.95, 0.15, 0, 0.24, 0, { color: WOOD.dark });
    for (const y of [0.3, 2.42, 3.02]) k.boxB(M, 0.166, 0.045, 0.166, 0, y, 0, { color: iron });
    k.geo(turnedGeo([[0.13, 0], [0.13, 0.03], [0.13, 0.03], [0.0, 0.13]], 4, WOOD.black, 1), W, 0, 3.18, 0, 1, 1, 1, { ry: Math.PI / 4, keepColors: true });
    // Ausleger: geschmiedeter Arm mit Volute
    k.geo(tubeGeo([[0, 2.94, 0.06], [0, 2.96, 0.36], [0, 2.95, 0.6], [0, 2.99, 0.69], [0, 3.06, 0.66], [0, 3.05, 0.59], [0, 3.01, 0.61]], [0.02, 0.018, 0.016, 0.014, 0.012, 0.01, 0.008], 6, iron), M, 0, 0, 0, 1, 1, 1, { keepColors: true });
    k.geo(tubeGeo([[0, 2.45, 0.075], [0, 2.52, 0.24], [0, 2.7, 0.36], [0, 2.86, 0.34], [0, 2.87, 0.22], [0, 2.78, 0.2], [0, 2.75, 0.26]], [0.018, 0.017, 0.015, 0.013, 0.012, 0.01, 0.008], 6, iron), M, 0, 0, 0, 1, 1, 1, { keepColors: true });
    // Laterne
    const ly = 2.48;
    const lz = 0.6;
    k.part(GEO.torus(0.2, 5, 10), M, 0, 2.905, lz, 0.036, 0.036, 0.036, { ry: Math.PI / 2, color: iron });
    lanternAt(e, k, e.mats.lanternGlass, 0, 2.885, lz, 1.12);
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
      // Beinpaar, Sitzträger, geschweifte Armlehne
      k.rod(W, sx * 0.68, 0, 0.19, sx * 0.68, 0.62, 0.15, 0.065, { color: WOOD.dark });
      k.rod(W, sx * 0.68, 0, -0.2, sx * 0.68, 0.92, -0.29, 0.065, { color: WOOD.dark });
      k.boxB(W, 0.05, 0.07, 0.4, sx * 0.68, 0.33, -0.02, { color: WOOD.dark });
      k.boxB(W, 0.045, 0.05, 0.34, sx * 0.68, 0.1, 0, { color: WOOD.dark });
      k.rod(W, sx * 0.68, 0.62, 0.24, sx * 0.68, 0.66, -0.27, 0.075, { d: 0.035, color: WOOD.mid });
    }
    k.boxB(W, 1.32, 0.045, 0.045, 0, 0.1, 0, { color: WOOD.dark });
    for (let i = 0; i < 4; i++) k.boxB(W, 1.56, 0.035, 0.098, 0, 0.41 - (i === 1 || i === 2 ? 0.006 : 0), -0.16 + i * 0.107, { color: shade(WOOD.mid, 0.92 + ((i * 2) % 3) * 0.07) });
    for (let i = 0; i < 3; i++) k.box(W, 1.56, 0.1, 0.028, 0, 0.6 + i * 0.125, -0.236 - i * 0.012, { color: shade(WOOD.mid, 0.95 + (i % 2) * 0.08), rx: -0.1 });
    col(e, f, 0, -0.03, 0.82, 0.24, 0.9);
  },

  barrel(p, e) {
    const f = frame(p, e, 0.3);
    const closed = (p.variant ?? 0) % 2 === 1;
    barrelAt(e, f.k, 0, 0, 0, { lid: closed, open: !closed, color: closed ? '#9a6a40' : '#a87448', ry: f.rnd() * 6 });
    if (closed) bucketAt(e, f.k, 0.04, 0.92, 0.02);
    else {
      f.k.cylB(e.b2.waterStill, 0.236, 0.01, 0, 0.8, 0, { seg: 20 });
      // Schöpfkelle hängt am Rand
      f.k.geo(tubeGeo([[0.2, 0.8, 0.06], [0.235, 0.94, 0.07], [0.27, 0.93, 0.075], [0.272, 0.86, 0.075]], 0.008, 6, '#8a7048'), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    }
    ccol(e, f, 0, 0, 0.32, 0.95);
    surface(e, f, 0, 0, 0.2, 0.2, 0.92);
  },

  barrel_stack(p, e) {
    const f = frame(p, e, 1.0);
    const { k } = f;
    for (const sx of [-1, 1]) {
      k.boxB(e.W, 1.9, 0.1, 0.1, 0, 0, sx * 0.28, { color: WOOD.dark });
      for (const x of [-0.93, 0.93]) k.box(e.W, 0.16, 0.12, 0.09, x, 0.13, sx * 0.28, { rz: x > 0 ? 0.6 : -0.6, color: WOOD.mid });
    }
    for (let i = 0; i < 3; i++) barrelAt(e, k, -0.6 + i * 0.6, 0.06, 0, { lying: true, ry: Math.PI / 2, color: i === 1 ? '#9a6a40' : '#a87448' });
    for (let i = 0; i < 2; i++) barrelAt(e, k, -0.3 + i * 0.6, 0.57, 0, { lying: true, ry: Math.PI / 2, color: '#a07046' });
    barrelAt(e, k, 0, 1.08, 0, { lying: true, ry: Math.PI / 2, color: '#9a6a40' });
    col(e, f, 0, 0, 0.95, 0.5, 1.7);
  },

  crate(p, e) {
    const f = frame(p, e, 0.4);
    const open = f.rnd() < 0.45;
    crateAt(e, f.k, 0, 0, 0, 0.7, 0, '#b8925e', open);
    if (open) f.k.geo(strawLitterGeo(Math.floor(f.rnd() * 3)), e.b2.strawVC, 0, 0.6, 0, 0.29, 1.4, 0.29, { keepColors: true });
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
    const B = (x: number, y: number, z: number, r: number, len: number, cut: 0 | 1 | 2, o: { ry?: number; rz?: number; rx?: number }): void => k.geo(billetGeo(cut, Math.floor(rnd() * 3)), e.VC, x, y, z, r, r, len, { ...o, keepColors: true });
    // Holzstapel zwischen Pfosten, Scheite liegen entlang lokal Z
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.boxB(W, 0.08, sz > 0 ? 1.42 : 1.6, 0.08, sx * 1.07, 0, sz * 0.26, { color: WOOD.dark });
    for (const sz of [-1, 1]) k.boxB(W, 2.2, 0.08, 0.09, 0, 0, sz * 0.2, { color: WOOD.dark });
    for (let row = 0; row < 8; row++) {
      let x = -0.98 + rnd() * 0.04;
      while (x < 0.96) {
        const cut = (rnd() < 0.3 ? 0 : rnd() < 0.5 ? 1 : 2) as 0 | 1 | 2, r = (cut === 0 ? 0.082 : cut === 1 ? 0.112 : 0.145) * (0.92 + rnd() * 0.16), wd = cut === 0 ? r * 1.9 : r * 1.4;
        if (x + wd > 1.03) break;
        B(x + wd / 2, 0.16 + row * 0.146 + (rnd() - 0.5) * 0.015, (rnd() - 0.5) * 0.06, r, 0.6 + rnd() * 0.08, cut, { rz: cut === 2 ? Math.floor(rnd() * 4) * 1.571 + (rnd() - 0.5) * 0.4 : cut === 1 ? (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.3 : rnd() * 6 });
        x += wd * 0.99;
      }
    }
    // Pultdach aus Brettern
    for (const sz of [-1, 1]) k.boxB(W, 2.3, 0.07, 0.07, 0, sz > 0 ? 1.42 : 1.6, sz * 0.26, { color: WOOD.dark });
    for (let i = 0; i < 9; i++) k.box(W, 0.262, 0.03, 0.95, -1.08 + i * 0.27, 1.6 + (i % 2) * 0.016, 0, { rx: 0.33, color: shade('#7a5a40', 0.8 + rnd() * 0.35) });
    // Hackklotz mit Beil und frischen Scheiten
    k.geo(logGeo(1), e.VC, 1.6, 0.23, 0.5, 0.25, 0.25, 0.46, { rx: Math.PI / 2, keepColors: true });
    const ax = k.at(1.58, 0.535, 0.5, 0.7, 1, 0, 0.5);
    ax.geo(axeHead(), e.b2.metal, 0, 0, 0, 0.13, 0.13, 0.13, { rz: -Math.PI / 2, color: '#7a7e86' });
    ax.geo(tubeGeo([[-0.05, 0.008, 0], [0.16, 0.0, 0], [0.38, 0.02, 0], [0.56, 0.0, 0], [0.63, -0.02, 0]], [0.016, 0.015, 0.014, 0.016, 0.02], 8, '#a8804e'), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    for (let i = 0; i < 6; i++) B(1.25 + rnd() * 0.7, 0.06, 0.9 + rnd() * 0.4, 0.1, 0.42, (i % 2 ? 2 : 1) as 1 | 2, { ry: rnd() * 3, rz: rnd() * 6 });
    // Späne
    for (let i = 0; i < 14; i++) k.box(W, 0.05 + rnd() * 0.04, 0.008, 0.02, 1.25 + rnd() * 0.8, 0.006, 0.35 + rnd() * 0.8, { ry: rnd() * 3, color: '#d8b684', detail: 'fine', cast: false });
    col(e, f, 0, 0, 1.15, 0.4, 1.4);
    ccol(e, f, 1.6, 0.5, 0.28, 0.5);
  },

  anvil_outdoor(p, e) {
    const f = frame(p, e, 0.4);
    const { k } = f;
    k.geo(logGeo(2), e.VC, 0, 0.275, 0, 0.3, 0.3, 0.55, { rx: Math.PI / 2, keepColors: true });
    for (const y of [0.1, 0.44]) k.geo(turnedGeo([[0.29, 0], [0.322, 0], [0.322, 0], [0.322, 0.04], [0.322, 0.04], [0.29, 0.04]], 20, '#45433f', 1), e.b2.metal, 0, y, 0, 1, 1, 1, { keepColors: true });
    anvilAt(e, k, 0, 0.55, 0);
    // Hammer auf dem Klotz, Zange lehnt daran
    const h = k.at(0.1, 0.565, 0.22, 0.5);
    h.rod(e.W, -0.02, 0.02, 0, 0.3, 0.02, 0, 0.012, { seg: 7, color: WOOD.mid });
    h.box(e.b2.metal, 0.05, 0.045, 0.13, 0, 0.024, 0, { color: '#4a4b50' });
    k.geo(tongsGeo(), e.b2.metal, -0.34, 0.02, 0.2, 1, 1, 1, { rx: -0.35, ry: 0.4, keepColors: true });
    ccol(e, f, 0, 0, 0.42, 0.9);
  },

  scrap_pile(p, e) {
    const f = frame(p, e, 0.7);
    const { k, rnd } = f;
    const M = e.b2.metal;
    const rust = ['#6a4a34', '#5a5452', '#7a5a3e', '#4a4846', '#8a6a4a'];
    k.geo(moundGeo(0.8, 0.65, 0.2, 0.25, 5), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    // Bleche, Stangen, Reifen
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.28, d = rnd() * 0.5;
      k.box(M, 0.12 + rnd() * 0.24, 0.012, 0.08 + rnd() * 0.14, Math.cos(a) * d, 0.16 + rnd() * 0.16, Math.sin(a) * d * 0.8, { rx: (rnd() - 0.5) * 1.4, ry: rnd() * 3, rz: (rnd() - 0.5) * 1.4, color: pick(rnd, rust) });
    }
    for (let i = 0; i < 6; i++) { const a = rnd() * 6.28, x = Math.cos(a) * 0.3, z = Math.sin(a) * 0.25; k.rod(M, x, 0.12, z, x + Math.cos(a + 1) * 0.45, 0.2 + rnd() * 0.3, z + Math.sin(a + 1) * 0.4, 0.011 + rnd() * 0.008, { seg: 6, color: pick(rnd, rust) }); }
    for (let i = 0; i < 5; i++) horseshoe(e, k, (rnd() - 0.5) * 0.9, 0.22, (rnd() - 0.5) * 0.7, 0.075, { rx: rnd() * 1.2, ry: rnd() * 3 });
    armsAt(e, k, 'sword', -0.32, 0.3, 0.12, { rz: 1.9, ry: 0.5 }, ['#7a6a5c', '#4a3020', '#6a5030']);
    armsAt(e, k, 'axe', 0.12, 0.26, 0.26, { rz: -1.35, ry: -0.6 }, ['#6a5c50', '#6a4c30', '#5a4a3a']);
    k.geo(helmGeo('#7a6e62', '#6a5638'), M, 0.05, 0.2, -0.22, 1, 1, 1, { rx: 1.0, ry: 0.7, keepColors: true });
    // Radreifen, gesprungener Kessel, Kette
    k.geo(turnedGeo([[0.42, 0], [0.45, 0], [0.45, 0], [0.45, 0.05], [0.45, 0.05], [0.42, 0.05], [0.42, 0]], 30, '#5a4a3e', 1), M, 0.4, 0.2, -0.15, 1, 1, 1, { rx: 0.35, rz: -0.4, keepColors: true });
    k.geo(turnedGeo([[0, 0], [0.12, 0.01], [0.17, 0.07], [0.18, 0.14], [0.165, 0.2], [0.185, 0.21], [0.185, 0.21], [0.172, 0.21], [0.155, 0.19], [0.165, 0.13], [0.1, 0.03], [0, 0.02]], 18, '#46403a'), M, -0.42, 0.12, -0.2, 1, 1, 1, { rz: 0.9, ry: 0.4, keepColors: true });
    for (let i = 0; i < 9; i++) k.part(GEO.torus(0.22, 5, 9), M, -0.12 + i * 0.055, 0.06 + 0.12 * Math.sin(1.4 - i * 0.16), 0.42 + Math.sin(i * 0.9) * 0.03, 0.026, 0.026, 0.04, { rx: i % 2 ? 1.4 : 0.2, ry: 1.2, color: '#5a5450' });
    ccol(e, f, 0, 0, 0.7, 0.5);
  },

  hay_bale(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    const S = e.b2.strawVC;
    const K = { keepColors: true, uvScale: 1.1 } as const;
    if ((p.variant ?? 0) % 2 === 0) {
      const bale = (x: number, y: number, z: number, ry: number, v: number) => k.geo(baleGeo(v), S, x, y, z, 1, 1, 1, { ...K, ry });
      bale(-0.32, 0, 0, 0.05, 0);
      bale(0.42, 0, 0.2, Math.PI / 2 + 0.1, 1);
      bale(0.0, 0.5, 0.05, 0.12, 2);
      k.geo(strawLitterGeo(1), S, 0.05, 0, 0.55, 0.95, 1, 0.8, K);
      // Heugabel lehnt an
      k.geo(poleGeo([[-0.98, 0, 0.4], [-0.9, 0.7, 0.24], [-0.82, 1.35, 0.1]], 0.017, 0.015, 2, '#a07c4c', 6), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
      for (const s of [-1, 0, 1]) k.geo(tubeGeo([[-0.82, 1.35, 0.1], [-0.81 + s * 0.05, 1.42, 0.09 + s * 0.03], [-0.79 + s * 0.065, 1.55, 0.06 + s * 0.04], [-0.78 + s * 0.06, 1.68, 0.05 + s * 0.04]], [0.01, 0.008, 0.006, 0.003], 5, '#5a5650'), e.b2.metal, 0, 0, 0, 1, 1, 1, { keepColors: true });
      col(e, f, 0.05, 0.1, 0.95, 0.6, 1.0);
      surface(e, f, 0.0, 0.05, 0.5, 0.25, 1.0);
    } else {
      k.geo(haystackGeo(Math.floor(rnd() * 2)), S, 0, 0, 0, 1, 1, 1, K);
      k.geo(poleGeo([[0, 1.3, 0], [0.02, 1.8, 0.01], [0.05, 2.2, 0.02]], 0.035, 0.026, 1, '#6a543c', 6), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
      k.geo(strawLitterGeo(2), S, 0.75, 0, 0.55, 0.9, 1, 0.75, K);
      ccol(e, f, 0, 0, 1.05, 1.6);
    }
  },

  trough(p, e) {
    const f = frame(p, e, 0.9);
    const { k } = f;
    const W = e.W;
    // Tränke aus schweren Bohlen, Wände leicht nach außen geneigt, Eisenbänder
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) k.rod(W, sx * 0.68, 0, sz * 0.3, sx * 0.68, 0.3, sz * 0.18, 0.09, { color: WOOD.dark });
      k.boxB(W, 0.09, 0.08, 0.6, sx * 0.68, 0.14, 0, { color: WOOD.dark });
      for (let i = 0; i < 2; i++) k.box(W, 1.94, 0.19, 0.05, 0, 0.31 + i * 0.192, sx * (0.232 + i * 0.022), { rx: sx * 0.115, color: shade(WOOD.mid, 0.86 + i * 0.12) });
      for (let i = 0; i < 2; i++) k.boxB(W, 0.05, 0.188, 0.42 + i * 0.045, sx * 0.88, 0.22 + i * 0.192, 0, { color: shade(WOOD.mid, 0.84 + i * 0.1) });
      for (const sz of [-1, 1]) k.box(e.b2.metal, 0.05, 0.42, 0.01, sx * 0.62, 0.405, sz * 0.272, { rx: sz * 0.115, color: '#45433f' });
      k.boxB(e.b2.metal, 0.05, 0.01, 0.46, sx * 0.62, 0.195, 0, { color: '#45433f' });
    }
    k.boxB(W, 1.9, 0.05, 0.46, 0, 0.2, 0, { color: shade(WOOD.mid, 0.7) });
    k.boxB(e.b2.waterStill, 1.76, 0.02, 0.45, 0, 0.5, 0, {});
    bucketAt(e, k, 1.25, 0, 0.25);
    k.geo(moundGeo(1.15, 0.5, 0.02, 0.5, 9), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    col(e, f, 0, 0, 0.97, 0.32, 0.6);
  },

  well(p, e) {
    const f = frame(p, e, 1.0);
    const { k } = f;
    const W = e.W;
    const M = e.b2.metal;
    k.geo(ringWallGeo(0.6, 0.83, 0.78, 4, 13, '#b8b0a0', 3), e.b2.rockVC, 0, -0.03, 0, 1, 1, 1, { keepColors: true, uvScale: 1.2 });
    k.geo(ringWallGeo(0.57, 0.88, 0.11, 1, 9, '#c8c0b0', 5), e.b2.rockVC, 0, 0.745, 0, 1, 1, 1, { keepColors: true, uvScale: 1.2 });
    // Kranz oben geschlossen
    k.geo(turnedGeo([[0.57, 0], [0.87, 0], [0.87, 0], [0.86, 0.006], [0.58, 0.006]], 27, '#c4bcac', 1), e.b2.rockVC, 0, 0.848, 0, 1, 1, 1, { keepColors: true, uvScale: 1.2 });
    k.cylB(e.b2.soot, 0.6, 0.02, 0, 0.35, 0, { seg: 16 });
    k.cylB(e.b2.waterStill, 0.59, 0.01, 0, 0.38, 0, { seg: 16 });
    k.geo(moundGeo(1.1, 1.1, 0.03, 0.75, 4), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    for (const sx of [-1, 1]) {
      k.boxB(W, 0.12, 2.02, 0.14, sx * 0.72, 0.5, 0, { color: WOOD.dark });
      k.boxB(W, 0.08, 0.1, 1.06, sx * 0.72, 2.34, 0, { color: WOOD.dark });
      for (const sz of [-1, 1]) { k.rod(W, sx * 0.72, 1.98, sz * 0.04, sx * 0.72, 2.36, sz * 0.4, 0.055, { color: WOOD.dark }); k.rod(W, sx * 0.86, 2.36, sz * 0.56, sx * 0.86, 2.95, 0, 0.06, { color: WOOD.dark }); }
      // Giebelfeld
      for (let i = 0; i < 3; i++) k.boxB(W, 0.022, 0.17, 0.74 - i * 0.24, sx * 0.84, 2.42 + i * 0.172, 0, { color: shade(WOOD.mid, 0.9 + i * 0.07) });
    }
    // Schindeldach
    const r = f.rnd;
    for (const s of [-1, 1]) for (let row = 0; row < 5; row++) { const t = (row + 0.5) / 5; shingleRow(k, W, 1.04, 11, row, 0.235, 2.33 + t * 0.66, s * (0.66 - t * 0.6), s * 0.83, '#6a4a34', r); }
    k.box(W, 2.1, 0.07, 0.09, 0, 3.0, 0, { color: WOOD.dark });
    // Haspel mit Kurbel, Seil und Eimer
    k.cyl(W, 0.075, 1.35, 0, 1.75, 0, { rz: Math.PI / 2, seg: 12, color: WOOD.mid });
    for (const sx of [-1, 1]) k.cyl(W, 0.13, 0.035, sx * 0.3, 1.75, 0, { rz: Math.PI / 2, seg: 14, color: WOOD.dark });
    k.geo(tubeGeo([[0.68, 1.75, 0], [0.86, 1.75, 0], [0.87, 1.74, 0.01], [0.87, 1.52, 0.04], [0.88, 1.5, 0.04], [1.06, 1.5, 0.04]], 0.014, 6, '#45433f', 4), M, 0, 0, 0, 1, 1, 1, { keepColors: true });
    k.cyl(W, 0.026, 0.13, 1.0, 1.5, 0.04, { rz: Math.PI / 2, color: WOOD.light, seg: 8 });
    for (let i = 0; i < 13; i++) k.part(GEO.torus(0.14, 5, 14), e.VC, -0.24 + i * 0.024, 1.75, 0, 0.09, 0.09, 0.09, { ry: Math.PI / 2 + 0.1, color: i % 2 ? '#b89a6a' : '#a4865a' });
    k.rod(e.VC, 0.05, 1.75, 0.09, 0.05, 1.27, 0.06, 0.011, { color: '#b89a6a', seg: 6 });
    bucketAt(e, k, 0.05, 0.92, -0.02, false, 1.1);
    ccol(e, f, 0, 0, 0.9, 1.0, 'prop', p.id);
    marker(e, p.id, f.x, f.y, f.z);
  },

  beehive(p, e) {
    const f = frame(p, e, 0.35);
    const { k, rnd } = f;
    for (let i = 0; i < 4; i++) k.boxB(e.W, 0.155, 0.035, 0.62, -0.24 + i * 0.16, 0.34, 0, { color: shade(WOOD.mid, 0.88 + (i % 3) * 0.08) });
    for (const s of [-1, 1]) {
      k.boxB(e.W, 0.62, 0.05, 0.05, 0, 0.295, s * 0.22, { color: WOOD.dark });
      for (const q of [-1, 1]) k.rod(e.W, q * 0.23, 0.32, s * 0.22, q * 0.27, 0, s * 0.26, 0.05, { color: WOOD.dark });
    }
    k.geo(skepGeo(), e.b2.strawVC, 0, 0.375, 0, 1, 1, 1, { ry: (rnd() - 0.5) * 0.4, keepColors: true, uvScale: 0.5 });
    addBees(e.ctx, k.point(0, 0.5, 0), 5);
    ccol(e, f, 0, 0, 0.36, 0.95);
  },

  chicken_coop(p, e) {
    const f = frame(p, e, 0.9);
    const { k, rnd } = f;
    const W = e.W;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.boxB(W, 0.09, 1.0 + (sz < 0 ? 0.6 : 0.32), 0.09, sx * 0.68, 0, sz * 0.48, { color: WOOD.dark });
    // Bretterwände, Vorderfront niedriger, Schlupfloch und Gitterfenster
    k.boxB(W, 1.36, 0.05, 0.96, 0, 0.42, 0, { color: WOOD.dark });
    for (const sx of [-1, 1]) plankBox(e, k, 0.92, 0.86, 0.03, sx * 0.68, 0.47, 0, '#a8845a', Math.PI / 2, 5);
    plankBox(e, k, 1.32, 1.1, 0.03, 0, 0.47, -0.48, '#a8845a', 0, 6);
    for (const [x, y, w, h, n] of [[-0.1, 0.47, 0.44, 0.86, 5], [0.58, 0.47, 0.16, 0.86, 5], [0.3, 0.86, 0.4, 0.47, 3], [-0.5, 0.47, 0.34, 0.26, 2], [-0.5, 1.12, 0.34, 0.21, 1]] as const) plankBox(e, k, w, h, 0.03, x, y, 0.48, '#a8845a', 0, n);
    k.box(e.b2.soot, 1.3, 0.84, 0.01, 0, 0.9, 0.43, { cast: false });
    for (let i = 0; i < 4; i++) k.cylB(W, 0.012, 0.42, -0.62 + i * 0.08, 0.72, 0.48, { seg: 6, color: WOOD.light });
    for (const sx of [-1, 1]) k.boxB(W, 0.035, 0.42, 0.045, 0.3 + sx * 0.19, 0.46, 0.49, { color: WOOD.dark });
    k.boxB(W, 0.44, 0.04, 0.05, 0.3, 0.86, 0.49, { color: WOOD.dark });
    // Pultdach aus überlappenden Brettern
    for (let i = 0; i < 6; i++) k.box(W, 1.72, 0.028, 0.275, 0, 1.36 + i * 0.062, 0.6 - i * 0.235, { rx: 0.2, color: shade('#7a5a40', 0.82 + ((i * 2) % 5) * 0.08) });
    // Hühnerleiter
    k.rod(W, 0.3, 0.48, 0.5, 0.3, 0.02, 1.25, 0.24, { d: 0.025, color: WOOD.mid });
    for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6; k.box(W, 0.22, 0.022, 0.026, 0.3, 0.5 * (1 - t) + 0.035, 0.5 + 0.75 * t, { color: WOOD.dark }); }
    // Legekasten seitlich mit Klappe
    plankBox(e, k, 0.34, 0.36, 0.5, -0.88, 0.55, 0, '#9a7850', 0, 2);
    k.box(W, 0.44, 0.03, 0.58, -0.89, 0.965, 0, { rz: 0.28, color: '#7a5a40' });
    k.geo(strawLitterGeo(0), e.b2.strawVC, 0.4, 0, 1.15, 0.7, 0.8, 0.5, { keepColors: true });
    // Futterschüssel
    k.geo(pot('bowl', '#8a6a4a', '#5a3a22'), e.b2.gloss, 0.85, 0, 0.72, 1.3, 1.3, 1.3, { keepColors: true });
    const hens: [number, number, number][] = [[0.9, 1.05, 0], [-0.4, 1.3, 1], [1.4, 0.2, 2]];
    for (const [x, z, c] of hens) k.geo(animalGeometry('chicken', c).far, e.VC, x, 0, z, 1, 1, 1, { ry: rnd() * 6, keepColors: true });
    col(e, f, 0, 0, 0.75, 0.55, 1.5);
  },

  scarecrow(p, e) {
    const f = frame(p, e, 0.2);
    const { k } = f;
    const F = e.b2.fabricVC;
    const K = { keepColors: true } as const;
    k.geo(poleGeo([[0, -0.2, 0], [0.01, 0.8, 0], [0, 1.95, 0.0]], 0.042, 0.034, 3, '#6a543c'), e.VC, 0, 0, 0, 1, 1, 1, K);
    k.geo(poleGeo([[-0.8, 1.44, 0.01], [0, 1.52, 0.02], [0.8, 1.5, 0]], 0.03, 0.026, 4, '#6a543c', 6), e.VC, 0, 0, 0, 1, 1, 1, K);
    // Hemd: Rumpf als Kittel, Ärmel über den Querstock gezogen
    k.geo(scareShirtGeo(), F, 0, 0, 0, 1, 1, 1, K);
    for (const [x, y, z, s, c, rz] of [[0.12, 1.12, 0.165, 0.11, '#a83a2a', 0.2], [-0.13, 1.3, 0.15, 0.09, '#c8a040', -0.3], [0.05, 0.9, 0.2, 0.1, '#5a7a4a', 0.1]] as [number, number, number, number, string, number][]) k.box(F, s, s, 0.008, x, y, z, { rz, rx: -0.1, color: c });
    // Strohhände und Stroh unter dem Saum
    for (const sx of [-1, 1]) k.geo(strawTuftGeo(sx > 0 ? 1 : 2), e.b2.strawVC, sx * 0.72, 1.47, 0, 0.9, 1, 0.9, { rz: sx * 1.57, keepColors: true });
    k.geo(strawTuftGeo(3), e.b2.strawVC, 0, 0.82, 0.01, 1.3, 1.1, 1.2, { rx: Math.PI, keepColors: true });
    k.geo(strawTuftGeo(4), e.b2.strawVC, 0, 1.6, 0, 0.8, 0.5, 0.8, { rx: Math.PI, keepColors: true });
    // Kopf aus Sackleinen, Schnur am Hals, aufgenähtes Gesicht
    const h = k.at(0.01, 1.62, 0.01, 0.12, 1, 0.08, 0.06);
    h.geo(turnedGeo([[0.05, 0], [0.065, 0.015], [0.05, 0.03], [0.1, 0.07], [0.15, 0.15], [0.158, 0.23], [0.13, 0.32], [0.07, 0.37], [0, 0.38]], 16, '#c8a878'), F, 0, 0, 0, 1, 1, 0.94, K);
    h.part(GEO.torus(0.12, 5, 14), e.VC, 0, 0.022, 0, 0.066, 0.066, 0.066, { rx: Math.PI / 2, color: '#7a5a34' });
    for (const sx of [-1, 1]) { h.cyl(e.VC, 0.022, 0.012, sx * 0.055, 0.225, 0.139, { rx: Math.PI / 2, ry: 0, rz: -sx * 0.35, seg: 10, color: '#2a2018' }); }
    h.geo(tubeGeo([[-0.07, 0.15, 0.127], [-0.03, 0.13, 0.142], [0.03, 0.13, 0.142], [0.07, 0.155, 0.127]], 0.004, 4, '#3a2418'), e.VC, 0, 0, 0, 1, 1, 1, K);
    for (let i = 0; i < 5; i++) h.box(e.VC, 0.004, 0.026, 0.006, -0.055 + i * 0.028, 0.137 + Math.abs(i - 2) * 0.006, 0.141 - Math.abs(i - 2) * 0.004, { color: '#3a2418', cast: false });
    // Strohhut mit welliger Krempe
    h.geo(strawHatGeo(), e.b2.strawVC, 0, 0.29, 0, 1, 1, 1, { keepColors: true, uvScale: 0.4, rz: 0.1 });
    k.geo(crowGeo(), e.VC, 0.56, 1.525, 0.0, 1, 1, 1, { ry: 0.8, keepColors: true });
    ccol(e, f, 0, 0, 0.2, 1.9);
  },

  laundry_line(p, e) {
    const f = frame(p, e, 2.0);
    const { k } = f;
    const W = e.W;
    const F = e.b2.fabricVC;
    const K = { keepColors: true } as const;
    for (const x of [-2.1, 2.1]) {
      const [wx, wz] = rotXZ(f.x, f.z, f.rot, x, 0);
      const gy = e.h(wx, wz) - f.y;
      k.geo(poleGeo([[x, gy - 0.1, 0], [x * 1.005, 1, 0.01], [x * 0.995, 1.98, 0]], 0.05, 0.04, x > 0 ? 1 : 2, '#6a543c'), e.VC, 0, 0, 0, 1, 1, 1, K);
      k.boxB(W, 0.05, 0.06, 0.52, x, 1.8, 0, { color: WOOD.dark });
      for (const s of [-1, 1]) k.rod(W, x, 1.62, 0, x, 1.82, s * 0.2, 0.035, { color: WOOD.dark });
    }
    // Leine mit Durchhang
    const sag = (u: number) => 1.84 - Math.sin(Math.PI * u) * 0.18;
    k.geo(tubeGeo(Array.from({ length: 9 }, (_, i) => [-2.1 + (4.2 * i) / 8, sag(i / 8), 0] as [number, number, number]), 0.0065, 5, '#d8cca8', 2), e.VC, 0, 0, 0, 1, 1, 1, K);
    const items: [Garment, number, number, number, string, string][] = [['sheet', -1.42, 0.78, 0.92, '#ece8dc', '#d8d0bc'], ['shirt', -0.62, 0.46, 0.58, '#7a9ac0', '#e8e0cc'], ['trousers', 0.0, 0.4, 0.86, '#8a7458', '#6a5640'], ['smock', 0.68, 0.44, 0.88, '#c8784a', '#e8dcc0'], ['towel', 1.24, 0.36, 0.5, '#9ab07a', '#e8e4d0'], ['socks', 1.66, 0.3, 0.42, '#d8ccb0', '#a83a2a']];
    const seed = Math.floor(f.rnd() * 3);
    for (const [i, [kind, x, w, h, c, t]] of items.entries()) {
      const y = sag((x + 2.1) / 4.2);
      k.geo(laundryGeo(kind, w, h, c, t, seed + i), F, x, y, 0, 1, 1, 1, K);
      for (const dx of [-w / 2 + 0.05, w / 2 - 0.05]) for (const s of [-1, 1]) k.box(W, 0.012, 0.075, 0.009, x + dx, y - 0.008, s * 0.014, { rx: s * 0.12, color: '#d8b888', detail: 'fine', cast: false });
    }
    // Wäschekorb darunter
    const b = k.at(1.0, 0, 0.62, 0.4);
    b.geo(wickerGeo(0.2, 0.28, 0.24), F, 0, 0, 0, 1, 1, 1, K);
    b.geo(pillowGeo(0.42, 0.16, 0.4, '#e8e2d2'), F, 0.0, 0.21, 0.0, 1, 1, 1, { ...K, ry: 0.5 });
    ccol(e, f, -2.1, 0, 0.1, 2.0);
    ccol(e, f, 2.1, 0, 0.1, 2.0);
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
    const K = { keepColors: true } as const;
    const pole = (a: [number, number, number], b: [number, number, number], r: number, s: number) => k.geo(poleGeo([a, [(a[0] + b[0]) / 2 + 0.012, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + 0.01], b], r, r * 0.86, s, '#7a6248', 6), e.VC, 0, 0, 0, 1, 1, 1, K);
    for (const sx of [-1, 1]) {
      pole([sx * 1.0, 0, -0.5], [sx * 1.0, 1.95, 0.07], 0.034, 1);
      pole([sx * 1.0, 0, 0.5], [sx * 1.0, 1.95, -0.07], 0.034, 2);
      k.geo(ropeCoilGeo(0.048, 0.008, 3), e.VC, sx * 1.0, 1.74, 0, 1, 1, 1, K);
    }
    pole([-1.18, 1.78, 0], [1.18, 1.76, 0], 0.03, 3);
    pole([-1.12, 1.24, 0.21], [1.12, 1.26, 0.21], 0.026, 4);
    for (let i = 0; i < 11; i++) {
      const x = -0.9 + i * 0.18, low = i % 2 === 1, yb = low ? 1.25 : 1.76, zb = low ? 0.21 : 0;
      k.rod(e.VC, x, yb + 0.02, zb + 0.03, x, yb - 0.09, zb + 0.004, 0.0035, { color: '#c8b890', seg: 4 });
      // Schwanz oben, Kopf hängt nach unten
      k.geo(foodGeo('fish', i % 3), e.b2.gloss, x, yb - 0.27, zb, 1.12 + rnd() * 0.15, 1.12, 1.12, { ...K, rz: Math.PI / 2, ry: rnd() * 0.7 - 0.35 + (i % 3 ? 0 : Math.PI) });
    }
    k.geo(netGeo(1.5, 1.05, 18, 13), e.VC, -0.2, 1.8, 0.04, 1, 1, 1, { ...K, rx: -0.42 });
    k.geo(wickerGeo(0.2, 0.26, 0.24, '#b08a52', true), e.b2.fabricVC, 0.62, 0, 0.62, 1, 1, 1, K);
    for (let i = 0; i < 5; i++) k.geo(foodGeo('fish', i % 3), e.b2.gloss, 0.62 + (rnd() - 0.5) * 0.14, 0.15 + i * 0.022, 0.62 + (rnd() - 0.5) * 0.1, 1, 1, 1, { ...K, ry: rnd() * 6 });
    col(e, f, 0, 0, 1.1, 0.5, 1.9);
  },

  gravestone(p, e) {
    const [x, z] = p.pos;
    const special = e.region.readables.some((r) => r.kind === 'tablet' && Math.hypot(r.pos[0] - x, r.pos[1] - z) < 0.3);
    const f = frame(p, e, 0.5);
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    const K = { keepColors: true } as const;
    const stone = pick(rnd, ['#cfcabe', '#c4bfb4', '#d6d0c4']);
    const v = (p.variant ?? 0) % 3;
    // Grabhügel vor dem Stein, an der Fußseite ein Strauß
    const seed = Math.floor(rnd() * 3);
    k.geo(moundGeo(0.5, 0.95, 0.17, 0.85, 20 + seed), e.VC, 0, 0, 0.98, 1, 1, 1, K);
    if (special) {
      k.boxB(S, 1.06, 0.14, 0.46, 0, -0.08, 0, { color: shade(stone, 0.8) });
      k.boxB(S, 0.96, 0.08, 0.34, 0, 0.05, 0, { color: shade(stone, 0.92) });
      k.geo(headstoneGeo('tablet', stone), S, 0, 0, 0, 1, 1, 1, K);
      k.box(e.b2.engraved, 0.66, 0.7, 0.006, 0, 0.62, 0.102, { uv: 'keep' });
      sunDisc(k.at(0, 1.33, 0.104), goldVC(e), 0.1, GOLD_OPTS.color);
      for (let i = 0; i < 3; i++) k.geo(bouquetGeo(i), e.b2.leaf, -0.22 + i * 0.22, 0.02, 0.34, 1, 1, 1, { ...K, rx: 0.9, ry: i - 1 });
      k.geo(candleGeo(0.035, 0.1, 2), e.b2.gloss, 0.4, 0.05, 0.19, 1, 1, 1, K);
      col(e, f, 0, 0, 0.5, 0.22, 1.5);
      return;
    }
    if (v === 0) {
      const kk = k.at(0, 0, 0, 0, 1, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.06);
      kk.geo(headstoneGeo('round', stone), S, 0, 0, 0, 1, 1, 1, K);
      kk.box(e.b2.engraved, 0.42, 0.4, 0.006, 0, 0.38, 0.081, { uv: 'keep' });
      if (rnd() < 0.7) k.geo(bouquetGeo(seed), e.b2.leaf, 0.12, 0.03, 0.3, 1, 1, 1, { ...K, rx: 1.0, ry: 0.5 });
    } else if (v === 1) {
      const kk = k.at(0, 0, 0, 0, 1, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06);
      kk.boxB(S, 0.52, 0.14, 0.34, 0, -0.08, 0, { color: shade(stone, 0.82) });
      kk.boxB(S, 0.38, 0.09, 0.25, 0, 0.055, 0, { color: shade(stone, 0.92) });
      kk.geo(headstoneGeo('cross', stone), S, 0, 0.04, 0, 1, 1, 1, K);
      kk.geo(wheelCrossRing(stone), S, 0, 0.865, 0, 1, 1, 1, K);
      kk.sphere(S, 0.05, 0.05, 0.03, 0, 0.865, 0.062, { color: shade(stone, 1.05), w: 12, h: 8 });
    } else {
      k.at(0, 0, 0, 0, 1, -0.16, 0.1).geo(headstoneGeo('broken', stone), S, 0, 0, 0, 1, 1, 1, K);
      // abgebrochenes Stück liegt im Gras
      k.geo(rockGeo(655, 0, 0.35), S, 0.3, 0.05, 0.28, 0.2, 0.06, 0.14, { ry: 0.6, color: stone });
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
    const tones = ['#c8c0b0', '#b8b0a0', '#d2cabb', '#aaa396'];
    for (let i = 0; i < 13; i++) for (const sz of [-1, 1]) k.geo(rockGeo((i * 3 + (sz > 0 ? 20 : 0)) % 24, 0, 0.25), S, -1.24 + (i / 12) * 2.48 + (rnd() - 0.5) * 0.04, 0.06, sz * 0.46, 0.13 + rnd() * 0.025, 0.1 + rnd() * 0.03, 0.1, { color: pick(rnd, tones), ry: rnd() * 6 });
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) k.geo(rockGeo(24 + i, 0, 0.25), S, sx * 1.31, 0.06, -0.33 + i * 0.22, 0.11, 0.11 + rnd() * 0.03, 0.12, { color: pick(rnd, tones), ry: rnd() * 6 });
    k.geo(moundGeo(1.24, 0.42, 0.16, 0.05, 31), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    // Stauden in Gruppen: niedrige vorn, hohe hinten
    const rows: [number, Bloom[]][] = [[-0.24, ['lupin', 'poppy', 'lupin']], [0.0, ['tulip', 'bluebell', 'poppy']], [0.24, ['daisy', 'marigold', 'daisy']]];
    for (const [z, kinds] of rows) for (let i = 0; i < 9; i++) {
      const x = -1.06 + i * 0.265 + (rnd() - 0.5) * 0.09;
      k.geo(bloomGeo(kinds[Math.floor(i / 3)], Math.floor(rnd() * 4)), e.b2.leaf, x, 0.1, z + (rnd() - 0.5) * 0.07, 1, 1, 1, { ry: rnd() * 6, keepColors: true });
    }
  },

  signpost(p, e) {
    const f = frame(p, e, 0.2);
    const { k } = f;
    const W = e.W;
    for (let i = 0; i < 6; i++) { const a = i * 1.05; k.geo(rockGeo(i, 0, 0.25), e.b2.rockVC, Math.cos(a) * 0.17, 0.03, Math.sin(a) * 0.17, 0.11, 0.09, 0.1, { ry: a * 3, color: shade('#b8b0a2', 0.85 + (i % 3) * 0.1) }); }
    k.boxB(W, 0.12, 2.6, 0.12, 0, -0.1, 0, { color: WOOD.dark });
    k.geo(turnedGeo([[0.115, 0], [0.115, 0.03], [0.115, 0.03], [0.0, 0.14]], 4, WOOD.black, 1), W, 0, 2.49, 0, 1, 1, 1, { ry: Math.PI / 4, keepColors: true });
    const arms: [number, number][] = [[2.15, Math.PI / 2], [1.85, -Math.PI / 2 + 0.3], [1.55, Math.PI]];
    for (const [y, a] of arms) {
      const kk = k.at(0, y, 0, a, 1, (hashUnit(`arm${y}${p.pos[0]}`) - 0.5) * 0.09);
      kk.geo(arrowBoardGeo(), e.b2.signText, 0, 0, 0, 1, 1, 1, { uv: 'keep' });
      for (const s of [-1, 1]) for (const yy of [-0.055, 0.055]) kk.sphere(e.b2.metal, 0.005, 0.011, 0.011, s * 0.026, yy, 0.14, { color: '#45433f', w: 6, h: 4, detail: 'fine', cast: false });
    }
    k.boxB(e.b2.metal, 0.132, 0.035, 0.132, 0, 2.38, 0, { color: '#45433f' });
    ccol(e, f, 0, 0, 0.18, 2.6);
    marker(e, p.id, f.x, f.y, f.z);
  },

  wayside_shrine(p, e) {
    const f = frame(p, e, 0.5);
    const { k } = f;
    const S = e.b2.rockVC;
    const K = { keepColors: true } as const;
    const stone = '#ece4d4';
    // Stufen, achteckiger Schaft mit Basis und Blattkapitell
    k.boxB(S, 0.84, 0.2, 0.84, 0, -0.1, 0, { color: shade(stone, 0.74) });
    k.boxB(S, 0.62, 0.12, 0.62, 0, 0.1, 0, { color: shade(stone, 0.88) });
    k.geo(turnedGeo([[0.23, 0], [0.23, 0.05], [0.23, 0.05], [0.19, 0.08], [0.2, 0.11], [0.15, 0.14], [0.15, 0.14], [0.13, 0.8], [0.13, 0.8], [0.155, 0.82], [0.15, 0.86], [0.135, 0.87], [0.135, 0.9]], 8, stone, 1, 0.2), S, 0, 0.22, 0, 1, 1, 1, { ...K, ry: Math.PI / 8 });
    leafCapital(k, S, 0.145, 0.26, 0, 1.1, 0, shade(stone, 1.02));
    k.boxB(S, 0.66, 0.08, 0.6, 0, 1.36, 0, { color: shade(stone, 0.92) });
    // Gehäuse mit Rundbogennische (offen nach +Z)
    k.boxB(S, 0.58, 0.66, 0.05, 0, 1.44, -0.225, { color: shade(stone, 0.9) });
    for (const sx of [-1, 1]) { k.boxB(S, 0.06, 0.66, 0.44, sx * 0.26, 1.44, 0, { color: stone }); k.geo(turnedGeo([[0.035, 0], [0.035, 0.03], [0.022, 0.05], [0.02, 0.33], [0.034, 0.36], [0.036, 0.4]], 10, stone), S, sx * 0.235, 1.44, 0.245, 1, 1, 1, K); }
    k.boxB(e.VC, 0.46, 0.6, 0.01, 0, 1.44, -0.195, { color: '#35548e', sharp: true });
    for (let i = 0; i < 9; i++) k.sphere(goldVC(e), 0.011, 0.011, 0.004, -0.17 + ((i * 7) % 9) * 0.0425, 1.6 + ((i * 5) % 9) * 0.045, -0.188, { ...GOLD_OPTS, w: 5, h: 3, cast: false });
    k.geo(nicheArchGeo(stone), S, 0, 1.44, 0.21, 1, 1, 1, K);
    // Satteldach aus Schieferplatten
    for (const s of [-1, 1]) for (let row = 0; row < 4; row++) for (let i = 0; i < 4; i++) k.box(S, 0.15, 0.022, 0.165, s * (0.4 - row * 0.112), 2.045 + row * 0.095, -0.24 + i * 0.16, { rz: -s * 0.7, color: shade('#868c96', 0.82 + ((i * 3 + row * 5) % 5) * 0.09) });
    for (const z of [-0.23, 0.225]) k.geo(gableGeo(0.62, 0.27), S, 0, 2.09, z, 1, 1, 1, { color: stone });
    k.boxB(S, 0.07, 0.06, 0.74, 0, 2.385, 0, { color: shade(stone, 0.85) });
    sunDisc(k.at(0, 2.575, 0.0), goldVC(e), 0.085, GOLD_OPTS.color);
    k.cylB(goldVC(e), 0.012, 0.09, 0, 2.43, 0, { ...GOLD_OPTS, seg: 6 });
    // Figur mit Mantel, Schleier und Strahlenkranz
    k.geo(figurineGeo(), e.b2.marble, 0, 1.45, -0.05, 1, 1, 1, K);
    k.geo(turnedGeo([[0.055, -0.004], [0.075, -0.004], [0.075, 0.004], [0.055, 0.004], [0.055, -0.004]], 20, '#e0b040', 1), goldVC(e), 0, 1.92, -0.085, 1, 1, 1, { ...K, rx: Math.PI / 2 });
    // Kerze & Blumen
    k.geo(turnedGeo([[0, 0], [0.04, 0], [0.045, 0.012], [0.02, 0.014], [0.022, 0.03], [0, 0.03]], 12, '#c09040'), brassVC(e), 0.15, 1.44, 0.14, 1, 1, 1, K);
    k.geo(candleGeo(0.018, 0.085, 1, false), e.b2.gloss, 0.15, 1.468, 0.14, 1, 1, 1, K);
    addFlame(e.ctx, k.point(0.15, 1.575, 0.14), 0.06, '#ffae4a', 0.8);
    e.ctx.lights.push({ pos: k.point(0.15, 1.62, 0.18), color: 0xffb060, intensity: 0.5, distance: 3.5, kind: 'candle', flicker: true, nightOnly: true });
    k.geo(pot('vase', '#6a5a86', '#d8c890'), e.b2.gloss, -0.14, 0.22, 0.24, 0.85, 0.85, 0.85, K);
    k.geo(bouquetGeo(1), e.b2.leaf, -0.14, 0.37, 0.24, 0.85, 0.85, 0.85, K);
    k.geo(bouquetGeo(2), e.b2.leaf, 0.2, 0.12, 0.36, 0.9, 0.9, 0.9, { ...K, rx: 1.1, ry: -0.4 });
    k.geo(moundGeo(0.62, 0.62, 0.02, 0.85, 12), e.VC, 0, 0, 0, 1, 1, 1, K);
    col(e, f, 0, 0, 0.38, 0.38, 2.3, 'prop', p.id);
  },

  apple_tree(p, e) {
    const f = frame(p, e, 0.3);
    const { k, rnd } = f;
    // knorriger, kurzer Stamm mit Astgabeln
    const lean = (rnd() - 0.5) * 0.3;
    const limbs: Limb[] = [{ path: [[0, -0.25, 0], [0, 0.1, 0], [lean * 0.4, 0.7, 0.05], [lean, 1.25, -0.03], [lean * 1.1, 1.72, 0]], radii: [0.36, 0.25, 0.19, 0.175, 0.17], radial: 10 }];
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(); limbs.push({ path: [[Math.cos(a) * 0.1, 0.34, Math.sin(a) * 0.1], [Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3], [Math.cos(a + 0.2) * 0.62, -0.14, Math.sin(a + 0.2) * 0.62]], radii: [0.12, 0.085, 0.03], radial: 6 }); }
    const branches: [number, number, number][] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd();
      const bx = Math.cos(a) * 1.0;
      const bz = Math.sin(a) * 1.0;
      const by = 2.3 + rnd() * 0.5;
      const kink = (rnd() - 0.5) * 0.3;
      limbs.push({ path: [[lean, 1.5, 0], [lean + bx * 0.38 - bz * kink, 1.78 + rnd() * 0.1, bz * 0.38 + bx * kink], [bx * 0.75 + bz * kink * 0.6, 2.05 + rnd() * 0.15, bz * 0.75], [bx * 1.1, by + 0.25, bz * 1.1]], radii: [0.12, 0.09, 0.065, 0.03], radial: 7 });
      branches.push([bx, by, bz]);
    }
    const blobs: [number, number, number, number][] = [[0, 2.9, 0, 1.25], [0.2, 3.7, -0.1, 0.8]];
    for (const [bx, by, bz] of branches) blobs.push([bx * 1.05, by + 0.2, bz * 1.05, 0.85 + rnd() * 0.25]);
    k.geo(foliageGeometry({ seed: Math.floor(rnd() * 900) + 1, clumps: blobs, palette: 'birch', leaf: 'small', cards: 15, size: 1.35, squash: 0.82, limbs, bark: { base: '#5c4a3a', top: '#7c6850', height: 2.4 } }), foliageMaterial(), 0, 0, 0, 1, 1, 1, LEAFY);
    const red = ['#b8281e', '#c4361e', '#c89a2a'];
    for (let i = 0; i < 26; i++) {
      const [x, y, z, r] = pick(rnd, blobs);
      const a = rnd() * Math.PI * 2;
      const el = (rnd() - 0.45) * 1.3;
      k.geo(foodGeo('apple', i % 3, pick(rnd, red)), e.b2.gloss, x + Math.cos(a) * Math.cos(el) * r * 0.98, y + Math.sin(el) * r * 0.8 - 0.05, z + Math.sin(a) * Math.cos(el) * r * 0.98, 1.5, 1.5, 1.5, { ry: rnd() * 6, keepColors: true, detail: 'detail', cast: false });
    }
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 0.6 + rnd() * 1.2;
      const [wx, wz] = rotXZ(f.x, f.z, f.rot, Math.cos(a) * d, Math.sin(a) * d);
      k.geo(foodGeo('apple', i % 3, red[i % 2]), e.b2.gloss, Math.cos(a) * d, e.h(wx, wz) - f.y, Math.sin(a) * d, 1.35, 1.35, 1.35, { ry: rnd() * 6, rx: rnd() * 0.6, keepColors: true });
    }
    ccol(e, f, 0, 0, 0.3, 4.0, 'tree');
  },

  /** Dorflinde mit achteckiger Rundbank (Weiler Lindenbruch, Version 2.18) */
  linden_tree(p, e) {
    const f = frame(p, e, 0.3);
    const { k, rnd } = f;
    // mächtiger Stamm mit Wurzelanläufen und durchgebogenen Ästen
    const limbs: Limb[] = [{ path: [[0, -0.35, 0], [0, 0.05, 0], [0.02, 0.5, 0.02], [0.05, 1.5, 0], [0.02, 2.5, -0.04], [0, 3.4, 0]], radii: [0.98, 0.76, 0.6, 0.5, 0.47, 0.42], radial: 16 }];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd() * 0.5, c = Math.cos(a), s = Math.sin(a), b = a + (rnd() - 0.5) * 0.5;
      limbs.push({ path: [[c * 0.34, 0.95, s * 0.34], [c * 0.6, 0.3, s * 0.6], [c * 0.88, 0.02, s * 0.88], [Math.cos(b) * 1.5, -0.18, Math.sin(b) * 1.5]], radii: [0.17, 0.2, 0.14, 0.05], radial: 7 });
    }
    const branches: [number, number, number][] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd() * 0.5;
      const r = 2.3 + rnd() * 0.8;
      const by = 4.7 + rnd() * 1.3;
      const c = Math.cos(a), s = Math.sin(a), y0 = 2.75 + rnd() * 0.5;
      limbs.push({ path: [[c * 0.1, y0, s * 0.1], [c * 0.75 - s * 0.12, y0 + 0.75, s * 0.75 + c * 0.12], [c * r * 0.65, y0 + (by - y0) * 0.68, s * r * 0.65], [c * r * 1.12, by + 0.3, s * r * 1.12]], radii: [0.27, 0.19, 0.13, 0.05], radial: 9 });
      branches.push([c * r, by, s * r]);
    }
    limbs.push({ path: [[0, 3.1, 0], [0.1, 4.6, 0.1], [-0.1, 6.2, 0], [0, 8.0, 0]], radii: [0.4, 0.28, 0.17, 0.05], radial: 9 });
    const blobs: [number, number, number, number][] = [[0, 5.6, 0, 2.2]];
    for (const [bx, by, bz] of branches) blobs.push([bx * 1.12, by + 0.2, bz * 1.12, 1.45 + rnd() * 0.45]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd() * 0.6;
      blobs.push([Math.cos(a) * 1.9, 7.1 + rnd() * 0.7, Math.sin(a) * 1.9, 1.3 + rnd() * 0.35]);
    }
    blobs.push([0, 8.7, 0, 1.4]);
    k.geo(foliageGeometry({ seed: 77, clumps: blobs, palette: 'oak', leaf: 'broad', cards: 18, size: 1.25, squash: 0.82, limbs, bark: { base: '#54453a', top: '#75634f', height: 6 } }), foliageMaterial(), 0, 0, 0, 1, 1, 1, LEAFY);
    // Rundbank: acht Felder aus je drei Brettern auf Böcken
    const wood = '#8a6a44';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = a + Math.PI / 8;
      for (let q = 0; q < 3; q++) { const r = 1.0 + q * 0.145; k.boxB(e.W, 2 * (r + 0.065) * Math.tan(Math.PI / 8) - 0.012, 0.045, 0.132, Math.cos(a) * r, 0.445, Math.sin(a) * r, { ry: -a + Math.PI / 2, color: shade(wood, 0.9 + ((i + q * 2) % 4) * 0.06) }); }
      const kk = k.at(Math.cos(b) * 1.22, 0, Math.sin(b) * 1.22, -b + Math.PI / 2);
      kk.boxB(e.W, 0.08, 0.06, 0.42, 0, 0.385, 0, { color: shade(wood, 0.75) });
      for (const s of [-1, 1]) kk.rod(e.W, 0, -0.08, s * 0.17, 0, 0.4, s * 0.12, 0.07, { color: shade(wood, 0.78) });
    }
    ccol(e, f, 0, 0, 1.4, 8.5, 'tree');
  },

  /** Firstzelt aus Segeltuch (Lager der Gefährten, Version 2.19); Öffnung bei lokal +Z. variant wählt die Tuchfarbe. */
  camp_tent(p, e) {
    const f = frame(p, e, 1.4);
    const { k } = f;
    const F = e.b2.fabricVC;
    const K = { keepColors: true } as const;
    const v = (p.variant ?? 0) % 3;
    const cloth = ['#cfc3a4', '#8a9478', '#b9a27c'][v];
    const trim = ['#7a2a22', '#3a4a5a', '#4a5a34'][v];
    const HW = 1.2, HD = 1.4, H = 1.85;
    for (const sx of [-1, 1]) {
      k.geo(tentSideGeo(HW, HD, H, sx, cloth, trim), F, 0, 0, 0, 1, 1, 1, K);
      for (const sz of [-1, 1]) {
        // Abspannleine mit Öse, Spannholz und Hering
        const a: [number, number, number] = [sx * HW * 0.52, H * 0.49, sz * HD * 0.98], b: [number, number, number] = [sx * (HW + 0.75), 0.05, sz * (HD + 0.25)];
        k.rod(e.VC, ...a, ...b, 0.008, { seg: 5, color: '#b09a6c' });
        k.part(GEO.torus(0.3, 5, 9), e.b2.metal, a[0], a[1], a[2], 0.02, 0.02, 0.02, { ry: 0.6, color: '#6a665c' });
        k.box(e.W, 0.035, 0.09, 0.02, a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55, a[2] + (b[2] - a[2]) * 0.55, { rz: sx * 0.9, color: WOOD.light });
        k.rod(e.W, sx * (HW + 0.79), 0.11, sz * (HD + 0.265), sx * (HW + 0.68), -0.1, sz * (HD + 0.23), 0.02, { seg: 7, color: '#6a5438' });
      }
      k.geo(tentEndGeo(HW, H - 0.03, sx as 1 | -1, shade(cloth, 0.95)), F, 0, 0, HD, 1, 1, 1, K);
    }
    k.geo(tentEndGeo(HW, H - 0.03, 0, shade(cloth, 0.9)), F, 0, 0, -HD, 1, 1, 1, { ...K, ry: Math.PI });
    for (const z of [-HD, HD]) k.geo(poleGeo([[0, -0.05, z * 0.995], [0.012, H * 0.5, z * 1.0], [0, H + 0.16, z * 0.995]], 0.036, 0.03, z > 0 ? 1 : 2, '#6a5238'), e.VC, 0, 0, 0, 1, 1, 1, K);
    k.geo(poleGeo([[0, H - 0.02, -HD - 0.16], [0, H - 0.045, 0], [0, H - 0.02, HD + 0.16]], 0.032, 0.03, 3, '#6a5238'), e.VC, 0, 0, 0, 1, 1, 1, K);
    // Wimpel an der Firststange
    k.geo(valanceGeo(0.34, 0.02, 0.26, 1, trim, trim, shade(trim, 1.4)), F, 0, H - 0.07, HD + 0.12, 1, 1, 1, K);
    // Bodenplane, Lager, Truhe und Gepäck
    k.box(F, HW * 1.7, 0.02, HD * 1.9, 0, 0.012, 0, { color: shade(cloth, 0.6) });
    const c = k.at(-0.52, 0.02, -0.92, 0.2);
    c.boxB(e.W, 0.52, 0.26, 0.34, 0, 0, 0, { color: '#6a5238' });
    c.boxB(e.W, 0.56, 0.05, 0.38, 0, 0.26, 0, { color: '#7a6044' });
    for (const sx of [-1, 1]) c.boxB(e.b2.metal, 0.04, 0.315, 0.355, sx * 0.17, 0, 0, { color: '#4a4742' });
    k.geo(quiltGeo(0.72, 1.6, 0.05, shade(trim, 1.25), shade(trim, 1.0), '#d8ccb0'), F, 0.45, 0.1, 0.05, 1, 1, 1, K);
    k.geo(pillowGeo(0.5, 0.13, 0.3, shade(cloth, 1.08)), F, 0.45, 0.12, -0.62, 1, 1, 1, K);
    sackAt(e, k, -0.08, 0.02, -1.05, shade(cloth, 0.92), 0.8, 0.66);
    lanternAt(e, k, e.mats.lanternGlass, 0, H - 0.08, HD * 0.35, 0.62);
    col(e, f, 0, -0.1, HW, HD - 0.1, H, 'prop', p.id);
  },

  /** Schlafrolle mit Decke und Kopfrolle; variant wählt die Deckenfarbe. Kopfende bei lokal −Z. */
  bedroll(p, e) {
    const f = frame(p, e, 0.6);
    const { k } = f;
    const F = e.b2.fabricVC;
    const K = { keepColors: true } as const;
    const blanket = ['#7a2a22', '#3a5a3a', '#3a4a6a', '#8a6a2a', '#5a3a5a', '#4a4a48', '#6a4a2a'][(p.variant ?? 0) % 7];
    k.geo(pillowGeo(0.84, 0.07, 1.96, '#b9a888'), F, 0, 0.02, 0, 1, 1, 1, K);
    k.geo(quiltGeo(0.84, 1.28, 0.05, blanket, shade(blanket, 1.18), shade(blanket, 1.5)), F, 0, 0.088, 0.3, 1, 1, 1, K);
    // zusammengerollter Mantel als Kissen
    k.geo(turnedGeo([[0, -0.31], [0.05, -0.31], [0.052, -0.3], [0.082, -0.305], [0.095, -0.28], [0.1, 0], [0.095, 0.28], [0.082, 0.305], [0.052, 0.3], [0.05, 0.31], [0, 0.31]], 16, shade(blanket, 0.75), 1, 0.12), F, 0, 0.13, -0.76, 1, 1, 1, { ...K, rz: Math.PI / 2 });
    for (const s of [-1, 1]) k.part(GEO.torus(0.09, 5, 16), e.VC, s * 0.17, 0.13, -0.76, 0.1, 0.1, 0.14, { ry: Math.PI / 2, color: '#5a4028' });
  },

  standing_stone(p, e) {
    const f = frame(p, e, 0.5);
    const { k, rnd } = f;
    const v = (p.variant ?? 0) % 3;
    const dims: [number, number, number][] = [[0.6, 1.5, 0.36], [0.54, 1.8, 0.34], [0.68, 1.3, 0.4]];
    const [sx, sy, sz] = dims[v];
    const tone = shade('#c8c4ba', 0.92 + rnd() * 0.12);
    const rx = (rnd() - 0.5) * 0.12, rz = (rnd() - 0.5) * 0.12;
    k.geo(mossy(menhirGeo(500 + v), tone, sx, sy, sz, 1.1), e.b2.rockVC, 0, sy * 0.85, 0, sx, sy, sz, { color: tone, keepColors: true, rx, rz, uvScale: 1.6 });
    k.geo(moundGeo(sx * 1.25, sz * 1.5, 0.13, 0.95, 40 + v), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + rnd(); k.geo(rockGeo(630 + i, 0, 0.3), e.b2.rockVC, Math.cos(a) * sx * 1.15, 0.05, Math.sin(a) * sz * 1.5, 0.13 + rnd() * 0.08, 0.1, 0.12, { ry: a, color: shade(tone, 0.92) }); }
    // eingehauene Spirale
    k.at(0, sy * 0.85, 0, 0, 1, rx, rz).geo(spiralGeo(), e.VC, 0, sy * 0.15, sz * 0.93, 0.15, 0.15, 0.3, { keepColors: true });
    ccol(e, f, 0, 0, Math.max(sx, sz) * 0.95, sy * 1.8, 'rock');
  },

  altar_stone(p, e) {
    const f = frame(p, e, 1.0);
    const { k, rnd } = f;
    const S = e.b2.rockVC;
    const K = { keepColors: true } as const;
    k.geo(mossy(rockGeo(601, 1, 0.12), '#bcb8ac', 0.32, 0.4, 0.45), S, -0.6, 0.3, 0, 0.32, 0.4, 0.45, K);
    k.geo(mossy(rockGeo(602, 1, 0.12), '#bcb8ac', 0.32, 0.4, 0.45), S, 0.6, 0.3, 0, 0.32, 0.4, 0.45, K);
    k.boxB(S, 2.1, 0.27, 1.15, 0, 0.62, 0, { color: '#cac6ba', rx: 0.02 });
    k.boxB(S, 2.0, 0.03, 1.05, 0, 0.885, 0, { color: '#d2cec2', rx: 0.02 });
    k.box(e.b2.engraved, 1.0, 0.46, 0.008, 0, 0.917, -0.02, { uv: 'keep', rx: -Math.PI / 2 + 0.02 });
    k.geo(moundGeo(0.36, 0.26, 0.05, 0.7, 51), e.VC, -0.72, 0.895, -0.3, 1, 1, 1, { ...K, ry: 0.4 });
    k.geo(moundGeo(1.35, 0.95, 0.1, 0.95, 52), e.VC, 0, 0, 0, 1, 1, 1, K);
    // Opfergaben: Schale mit Beeren, Äpfel, Strauß und Kerzen
    k.geo(pot('bowl', '#8a6a4a', '#5a3a22'), e.b2.gloss, 0.45, 0.915, 0.15, 1, 1, 1, K);
    for (let i = 0; i < 7; i++) k.sphere(e.b2.gloss, 0.019, 0.018, 0.019, 0.45 + Math.cos(i * 0.9) * (i ? 0.045 : 0), 0.965 + (i ? 0 : 0.014), 0.15 + Math.sin(i * 0.9) * (i ? 0.045 : 0), { color: i % 3 ? '#a8242a' : '#5a2a52', w: 8, h: 6 });
    k.geo(foodGeo('apple', 0), e.b2.gloss, 0.63, 0.915, 0.28, 1, 1, 1, K);
    k.geo(bouquetGeo(0), e.b2.leaf, -0.3, 0.94, 0.3, 0.9, 0.9, 0.9, { ...K, rx: 1.25, ry: 0.7 });
    for (const [x, z, h] of [[-0.85, 0.32, 0.12], [-0.76, 0.38, 0.07], [0.86, -0.3, 0.1]]) k.geo(candleGeo(0.028, h, Math.floor(rnd() * 3)), e.b2.gloss, x, 0.915, z, 1, 1, 1, K);
    col(e, f, 0, 0, 0.98, 0.55, 0.95, 'rock');
  },

  mill_sacks(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    // Palette aus Latten
    for (const z of [-0.4, 0, 0.4]) k.boxB(e.W, 1.4, 0.075, 0.1, 0, 0, z, { color: shade(WOOD.old, 0.8) });
    for (let i = 0; i < 6; i++) k.boxB(e.W, 0.205, 0.035, 1.0, -0.59 + i * 0.236, 0.08, 0, { color: shade(WOOD.old, 0.88 + (i % 3) * 0.1) });
    const flour = '#ece4d0';
    for (let i = 0; i < 4; i++) sackAt(e, k, -0.42 + (i % 2) * 0.62, 0.115, -0.24 + Math.floor(i / 2) * 0.5, shade(flour, 0.94 + rnd() * 0.08), (rnd() - 0.5) * 0.5 + (i % 2 ? Math.PI : 0), 1, true);
    sackAt(e, k, 0.0, 0.46, 0.0, flour, 1.4, 1, true);
    sackAt(e, k, 0.95, 0, 0.3, flour, 1.2);
    sackAt(e, k, 0.98, 0, -0.26, shade(flour, 0.96), 0.4, 0.86, false, true);
    // Mehlspuren
    k.geo(strawLitterGeo(0), e.b2.fabricVC, 0.9, 0.0, 0.62, 0.26, 0.15, 0.2, { color: '#f0eadc' });
    // Sackkarre: Holme mit Griffen, Sprossen, Schaufelblech
    const kk = k.at(-1.1, 0, 0.4, 0.4);
    for (const s of [-1, 1]) {
      kk.geo(tubeGeo([[s * 0.19, 0.03, 0.02], [s * 0.2, 0.5, -0.1], [s * 0.21, 1.05, -0.25], [s * 0.22, 1.18, -0.33], [s * 0.225, 1.22, -0.43]], [0.024, 0.024, 0.022, 0.02, 0.018], 8, WOOD.mid), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true });
      wheelAt(e, kk, s * 0.27, 0.15, -0.04, 0.15);
    }
    for (const [y, z] of [[0.28, -0.045], [0.58, -0.12], [0.88, -0.2]]) kk.boxB(e.W, 0.42, 0.05, 0.022, 0, y, z, { color: WOOD.light });
    kk.cyl(e.b2.metal, 0.012, 0.58, 0, 0.15, -0.04, { rz: Math.PI / 2, seg: 7, color: '#4a4742' });
    kk.boxB(e.b2.metal, 0.44, 0.012, 0.22, 0, 0.015, 0.13, { color: '#4a4a4c' });
    kk.boxB(e.b2.metal, 0.44, 0.1, 0.012, 0, 0.015, 0.03, { color: '#4a4a4c' });
    col(e, f, 0.1, 0.05, 0.85, 0.6, 1.0);
    surface(e, f, 0.0, 0.0, 0.6, 0.4, 0.95);
  },

  rock_big(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    const seed = Math.floor(hashUnit(`rock${p.pos[0]}|${p.pos[1]}`) * 1000);
    const tone = shade('#c0bcb2', 0.9 + rnd() * 0.15);
    k.geo(mossy(rockGeo(seed, 2, 0.24), tone, 1.6, 1.15, 1.3), e.b2.rockVC, 0, 0.55, 0, 1.6, 1.15, 1.3, { color: tone, keepColors: true, ry: rnd() * 6, uvScale: 1.8 });
    k.geo(mossy(rockGeo(seed + 1, 1, 0.26), tone, 0.5, 0.4, 0.45), e.b2.rockVC, 1.3, 0.15, 0.6, 0.5, 0.4, 0.45, { keepColors: true });
    for (let i = 0; i < 4; i++) { const a = rnd() * 6.28; k.geo(rockGeo(seed + 2 + i, 0, 0.28), e.b2.rockVC, Math.cos(a) * 1.6, 0.05, Math.sin(a) * 1.35, 0.14 + rnd() * 0.12, 0.1, 0.14, { ry: a, color: shade(tone, 0.94) }); }
    k.geo(moundGeo(1.75, 1.5, 0.05, 0.95, 60 + (seed % 2)), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
    ccol(e, f, 0, 0, 1.45, 1.8, 'rock');
  },

  campfire_old(p, e) {
    const f = frame(p, e, 0.8);
    const { k, rnd } = f;
    const K = { keepColors: true } as const;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + (rnd() - 0.5) * 0.12, r = 0.6 + (rnd() - 0.5) * 0.05;
      k.geo(rockGeo(700 + i, 1, 0.24), e.b2.rockVC, Math.cos(a) * r, 0.06, Math.sin(a) * r, 0.16 + rnd() * 0.03, 0.12 + rnd() * 0.03, 0.13, { ry: -a, color: shade('#b8b4ac', 0.62 + rnd() * 0.4) });
    }
    // Aschebett und verkohlte Scheite, sternförmig
    k.geo(turnedGeo([[0.56, -0.01], [0.5, 0.012], [0.38, 0.018], [0.22, 0.045], [0, 0.06]], 22, '#5a5650', 2, 0.35), e.VC, 0, 0, 0, 1, 1, 1, K);
    k.geo(turnedGeo([[0.3, 0.0], [0.2, 0.03], [0, 0.04]], 14, '#8e8a82', 2, 0.3), e.VC, 0.08, 0.03, -0.05, 1, 1, 0.8, K);
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + rnd() * 0.3; k.geo(charLogGeo(i), e.VC, Math.cos(a) * 0.23, 0.095 + (i % 2) * 0.03, Math.sin(a) * 0.23, 0.05 + rnd() * 0.012, 0.05, 0.46, { ry: -a - Math.PI / 2, rx: 0.16, ...K }); }
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, r = rnd() * 0.36; k.geo(rockGeo(720 + (i % 3), 0, 0.3), e.VC, Math.cos(a) * r, 0.045, Math.sin(a) * r, 0.03, 0.022, 0.026, { ry: a, color: i % 3 ? '#1e1a18' : '#4a4440' }); }
    // Sitzstamm mit Rinde & umgestürztes Dreibein samt Kessel
    k.geo(logGeo(3, 14), e.VC, 0, 0.18, 1.5, 0.2, 0.2, 1.5, { ...K, ry: Math.PI / 2 + 0.3 });
    for (const [x, z] of [[-0.2, -0.9], [-1.4, -1.0], [-0.75, -1.25]]) k.rod(e.b2.metal, -0.9, 0.05, -0.4, x, 0.02, z, 0.014, { color: '#4a4440', seg: 7 });
    k.part(GEO.torus(0.14, 5, 12), e.b2.metal, -0.88, 0.05, -0.42, 0.04, 0.04, 0.05, { ry: 0.9, color: '#4a4440' });
    k.geo(turnedGeo([[0, 0], [0.12, 0.008], [0.175, 0.07], [0.19, 0.14], [0.175, 0.2], [0.2, 0.215], [0.2, 0.215], [0.185, 0.215], [0.162, 0.19], [0.17, 0.13], [0.1, 0.03], [0, 0.02]], 22, '#38342f'), e.b2.metal, -1.2, 0.17, 0.1, 1, 1, 1, { ...K, rz: 1.25, ry: 0.5 });
  },
};

// ───────────────────────────── Hilfsmodelle ─────────────────────────────

type Limb = { path: [number, number, number][]; radii: number[]; radial?: number };

/** Gold/Messing im Außenbereich über das Vertex-Farb-Metall (spart Drawcalls) */
const GOLD_OPTS = { color: '#e0b040' };
function goldVC(e: Env): THREE.Material {
  return e.b2.metal;
}
function brassVC(e: Env): THREE.Material {
  return e.b2.metal;
}

export function anvilAt(e: { W: THREE.Material; b2: B2Mats }, k: Kit, x: number, y: number, z: number): void {
  k.geo(anvilGeo(), e.b2.metal, x, y, z, 1, 1, 1, { keepColors: true });
}

function buildCart(e: Env, f: Frame, broken: boolean): void {
  const W = e.W;
  const M = e.b2.metal;
  const { rnd } = f;
  // Wagenkasten entlang lokal Z (Deichsel nach +Z)
  const k = broken ? f.k.at(0, 0, 0, 0, 1, 0.05, -0.2) : f.k;
  const bedY = 0.62;
  for (let i = 0; i < 6; i++) k.boxB(W, 0.202, 0.045, 1.9, -0.52 + i * 0.208, bedY + 0.015, 0, { color: shade(WOOD.mid, 0.86 + ((i * 2) % 5) * 0.06) });
  for (const z of [-0.8, 0.0, 0.8]) k.boxB(W, 1.24, 0.07, 0.09, 0, bedY - 0.055, z, { color: WOOD.dark });
  for (const sx of [-1, 1]) {
    // Seitenbretter leicht ausgestellt, Rungen mit Beschlägen
    for (let i = 0; i < 2; i++) k.box(W, 0.035, 0.172, 1.92, sx * (0.645 + i * 0.028), bedY + 0.155 + i * 0.182, 0, { rz: -sx * 0.15, color: shade(WOOD.mid, 0.9 + i * 0.1 + (sx > 0 ? 0.04 : 0)) });
    k.boxB(W, 0.08, 0.09, 2.05, sx * 0.56, bedY - 0.09, 0, { color: WOOD.dark });
    for (const z of [-0.86, 0, 0.86]) {
      k.rod(W, sx * 0.645, bedY - 0.04, z, sx * 0.725, bedY + 0.5, z, 0.055, { d: 0.05, color: WOOD.dark });
      k.sphere(M, 0.01, 0.014, 0.014, sx * 0.735, bedY + 0.32, z, { color: '#45433f', w: 6, h: 4, detail: 'fine', cast: false });
    }
  }
  // Stirnwand, Heckklappe mit Riegeln
  plankBox(e, k, 1.32, 0.36, 0.035, 0, bedY + 0.06, 0.95, WOOD.mid, 0, 2);
  plankBox(e, k, 1.32, 0.36, 0.035, 0, bedY + 0.06, -0.96, WOOD.mid, 0, 2);
  for (const sx of [-1, 1]) k.boxB(M, 0.05, 0.37, 0.01, sx * 0.42, bedY + 0.055, -0.983, { color: '#45433f' });
  // Gabeldeichsel, leicht geschwungen, mit Eisenspitzen und Ortscheit
  for (const s of [-1, 1]) {
    k.geo(tubeGeo([[s * 0.42, bedY - 0.04, 0.3], [s * 0.41, bedY - 0.05, 1.0], [s * 0.37, 0.5, 1.6], [s * 0.3, 0.36, 2.1], [s * 0.27, 0.3, 2.42]], [0.045, 0.044, 0.038, 0.033, 0.028], 9, WOOD.dark), W, 0, 0, 0, 1, 1, 1, { keepColors: true });
    k.geo(tubeGeo([[s * 0.275, 0.313, 2.34], [s * 0.268, 0.297, 2.44], [s * 0.267, 0.293, 2.47]], [0.033, 0.032, 0.012], 9, '#45433f', 1), M, 0, 0, 0, 1, 1, 1, { keepColors: true });
  }
  k.rod(W, -0.39, 0.52, 1.55, 0.39, 0.52, 1.55, 0.05, { color: WOOD.dark });
  k.cyl(M, 0.032, 1.62, 0, 0.5, 0, { rz: Math.PI / 2, color: '#4a4742', seg: 9 });
  for (const sx of [-1, 1]) k.boxB(W, 0.1, 0.16, 0.16, sx * 0.56, 0.43, 0, { color: WOOD.dark });
  wheelAt(e, k, -0.78, 0.5, 0, 0.5, 0, Math.PI / 2);
  if (broken) {
    // Rad abgefallen und liegt daneben, Kiste/Fass verrutscht
    wheelAt(e, f.k, 1.3, 0.07, -0.3, 0.5, Math.PI / 2, 0.6, true);
    f.k.geo(rockGeo(611, 1, 0.25), e.b2.rockVC, 0.62, 0.12, 0.1, 0.22, 0.2, 0.22, { color: '#b8b4aa' });
    barrelAt(e, k, 0.1, bedY + 0.06, -0.3, { lid: true, color: '#9a6a40', scale: 0.85 });
    sackAt(e, k, -0.3, bedY + 0.06, 0.4, '#c8b08a', 0.4, 0.9, true);
    for (let i = 0; i < 4; i++) f.k.geo(foodGeo('apple', i % 3, '#b8281e'), e.b2.gloss, 0.9 + rnd() * 0.5, 0, 0.6 + rnd() * 0.7, 1.2, 1.2, 1.2, { keepColors: true, ry: rnd() * 6 });
    k.geo(turnedGeo([[0.23, -0.02], [0.24, -0.02], [0.24, 0.02], [0.23, 0.02], [0.23, -0.02]], 20, '#5a4a3a', 1), M, 0.76, 0.42, 0.05, 1, 1, 1, { rz: Math.PI / 2, rx: 0.3, keepColors: true });
  } else {
    wheelAt(e, k, 0.78, 0.5, 0, 0.5, 0, Math.PI / 2);
    // Stütze unter der Deichsel
    k.rod(W, 0, 0, 1.62, 0, 0.5, 1.55, 0.05, { color: WOOD.dark });
    // Ladung
    const load = rnd();
    if (load < 0.5) {
      for (let i = 0; i < 4; i++) sackAt(e, k, -0.28 + (i % 2) * 0.56, bedY + 0.06, -0.5 + Math.floor(i / 2) * 0.55, '#d8c8a0', rnd(), 0.85, true);
      barrelAt(e, k, 0, bedY + 0.06, 0.55, { lid: true, scale: 0.72 });
    } else {
      crateAt(e, k, -0.3, bedY + 0.06, -0.55, 0.55, 0.06);
      crateAt(e, k, 0.3, bedY + 0.06, -0.55, 0.5, -0.12);
      sackAt(e, k, 0, bedY + 0.06, 0.35, '#c8b08a', 0.3, 0.9, true);
    }
  }
  col(e, f, 0, 0.3, 0.85, 1.25, 1.3);
}

function buildBoatHull(e: Env, k: Kit): void {
  k.geo(hullGeo('#b08a60'), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true, uvScale: 0.8 });
  // Bodenbretter, Duchten mit Knien
  for (const x of [-0.17, 0, 0.17]) k.boxB(e.W, 0.155, 0.02, 1.9, x, 0.15, -0.05, { color: shade('#9a7a54', 0.86 + (x ? 0.08 : 0)) });
  for (const [z, w] of [[-0.72, 0.98], [0.3, 1.08]]) {
    k.boxB(e.W, w, 0.035, 0.24, 0, 0.36, z, { color: '#a88458' });
    for (const s of [-1, 1]) k.rod(e.W, s * (w / 2 - 0.05), 0.2, z, s * (w / 2 - 0.14), 0.36, z, 0.045, { color: '#7a5c3e' });
  }
  k.boxB(e.W, 0.62, 0.03, 0.34, 0, 0.44, -1.28, { color: '#a88458' });
  // Dollen und eingelegte Ruder
  for (const s of [-1, 1]) {
    for (const q of [-1, 1]) k.rod(e.b2.metal, s * 0.6, 0.53, -0.18 + q * 0.035, s * 0.6, 0.64, -0.18 + q * 0.045, 0.009, { seg: 6, color: '#5a5650' });
    k.geo(oarGeo(), e.W, s * 0.2, 0.44 + (s > 0 ? 0.03 : 0), 0.05, 1, 1, 1, { ry: -s * 0.13, rx: -0.02, keepColors: true });
  }
  k.boxB(e.b2.waterStill, 0.44, 0.01, 1.5, 0, 0.155, -0.05, {});
  // Tauwerk im Bug, Leine über den Steven, Korb
  k.geo(ropeCoilGeo(0.12, 0.014, 4), e.VC, 0, 0.36, 0.98, 1, 1, 1, { keepColors: true });
  k.geo(tubeGeo([[0.1, 0.4, 1.02], [0.06, 0.62, 1.38], [0.02, 0.86, 1.62], [0.05, 0.7, 1.72], [0.03, 0.56, 1.7]], 0.012, 6, '#c8b080'), e.VC, 0, 0, 0, 1, 1, 1, { keepColors: true });
  k.geo(wickerGeo(0.13, 0.17, 0.16, '#b08a52', true), e.b2.fabricVC, 0.16, 0.17, -0.42, 1, 1, 1, { keepColors: true });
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
  const K = { keepColors: true } as const;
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
      const tones = ['#dcd4c4', '#c6beb0', '#e6dece', '#bcb9ae', '#d2c2a8'];
      for (let j = 0; j < n; j++) {
        const t0 = (j / n) * len;
        const t1 = ((j + 1) / n) * len;
        const c = at((t0 + t1) / 2);
        const gmin = Math.min(at(t0).y, at(t1).y, c.y);
        const piece = t1 - t0 + 0.04;
        const kk = root.at(c.x, gmin, c.z, rot);
        // dunkler Kern, davor beidseitig einzeln gesetzte Steine in vier Lagen
        kk.boxB(e.b2.rockVC, piece, H + 0.3, T - 0.1, 0, -0.35, 0, { color: '#5f5a50', uvScale: 1.6, sharp: true });
        const rows = 4, rh = (H - 0.05) / rows;
        for (const sz of [-1, 1]) for (let r = 0; r < rows; r++) {
          const y0 = r === 0 ? -0.3 : r * rh, h = r === 0 ? rh + 0.3 : rh, m = Math.max(2, Math.round(piece / (0.34 + rnd() * 0.16)));
          let x = -piece / 2;
          const w = Array.from({ length: m }, () => 0.7 + rnd() * 0.7), sum = w.reduce((a, b) => a + b, 0);
          for (let q = 0; q < m; q++) {
            const wq = (w[q] / sum) * piece;
            kk.geo(wallStoneGeo(Math.floor(rnd() * 7), pick(rnd, tones)), e.b2.rockVC, x + wq / 2, y0 + h / 2 + (rnd() - 0.5) * 0.02, sz * (T / 2 - 0.055), wq * 1.03, h * 1.03, 0.055 + rnd() * 0.035, { ...K, ry: sz > 0 ? 0 : Math.PI, uvScale: 1.4, detail: 'core' });
            x += wq;
          }
        }
        // Stirnseiten am Anfang und Ende
        for (const q of [j === 0 ? -1 : 0, j === n - 1 ? 1 : 0]) if (q) for (let r = 0; r < rows; r++) {
          const y0 = r === 0 ? -0.3 : r * rh, h = r === 0 ? rh + 0.3 : rh;
          kk.geo(wallStoneGeo(r + 1, pick(rnd, tones)), e.b2.rockVC, q * (piece / 2 - 0.005), y0 + h / 2, 0, T * 1.02, h * 1.03, 0.07, { ...K, ry: (q * Math.PI) / 2, uvScale: 1.4, detail: 'core' });
        }
        // Abdecksteine
        const m = Math.max(2, Math.round(piece / 0.42));
        for (let q = 0; q < m; q++) {
          const xx = -piece / 2 + (q + 0.5) * (piece / m);
          const tone = shade('#c4beb2', 0.85 + rnd() * 0.25), hh = 0.1 + rnd() * 0.05;
          kk.geo(mossy(rockGeo(850 + ((j * 3 + q) % 8), 1, 0.1), tone, piece / m / 2, hh, T / 2), e.b2.rockVC, xx, H + 0.0, (rnd() - 0.5) * 0.04, piece / m / 2 + 0.035, hh * 0.75, T / 2 + 0.07, { ...K, ry: (rnd() - 0.5) * 0.2, rz: (rnd() - 0.5) * 0.1, uvScale: 1.4 });
        }
        // Bewuchs am Fuß
        if (rnd() < 0.6) kk.geo(moundGeo(0.45, 0.22, 0.07, 0.95, 70 + (j % 3)), e.VC, (rnd() - 0.5) * piece, c.y - gmin, (T / 2 + 0.06) * (rnd() < 0.5 ? 1 : -1), 1, 1, 1, { ...K, detail: 'detail' });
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
        const v = Math.floor(rnd() * 4);
        if (railFence) root.at(pp.x, pp.y, pp.z, rot + rnd() * 6).geo(poleGeo([[0, -0.15, 0], [v % 2 ? 0.015 : -0.01, 0.5, 0.01], [0, 1.1, 0]], 0.078, 0.066, v, '#8a7862', 8), e.VC, 0, 0, 0, 1, 1, 1, K);
        else {
          const kk = root.at(pp.x, pp.y, pp.z, rot);
          kk.boxB(W, 0.1, 1.2, 0.1, 0, -0.15, 0, { color: WOOD.dark });
          kk.geo(turnedGeo([[0.092, 0], [0.092, 0.022], [0.092, 0.022], [0, 0.085]], 4, WOOD.dark, 1), W, 0, 1.05, 0, 1, 1, 1, { ...K, ry: Math.PI / 4 });
        }
      }
      for (let j = 0; j < n; j++) {
        const a = posts[j];
        const b = posts[j + 1];
        for (const [q, hh] of (railFence ? [0.45, 0.85] : [0.3, 0.8]).entries()) {
          if (!railFence) { root.rod(W, a.x, a.y + hh, a.z, b.x, b.y + hh, b.z, 0.06, { d: 0.035, color: shade(WOOD.mid, 0.85 + rnd() * 0.2), detail: 'detail' }); continue; }
          // Stangenzaun: krumme Rundhölzer, an den Pfosten überstehend und mit Weidenruten gebunden
          const v = Math.floor(rnd() * 6), L = Math.hypot(b.x - a.x, b.z - a.z), sl = Math.atan2(b.y - a.y, L), side = q ? 0.06 : -0.06;
          const kk = root.at((a.x + b.x) / 2, (a.y + b.y) / 2 + hh + (rnd() - 0.5) * 0.04, (a.z + b.z) / 2, rot);
          kk.geo(railGeo(v), e.VC, 0, 0, side, (L + 0.34) / 2.7, 1, 1, { ...K, rz: sl, detail: 'detail' });
          for (const dy of [-0.02, 0.012]) root.at(a.x, a.y + hh, a.z, rot).part(GEO.torus(0.12, 4, 9), e.VC, 0, dy, side * 0.4, 0.092, 0.092, 0.092, { rx: Math.PI / 2 + dy * 8, color: '#a8905c', detail: 'fine' });
        }
        if (!railFence) {
          const segLen = b.t - a.t;
          const m = Math.floor(segLen / 0.17);
          for (let q = 1; q < m; q++) {
            const t = a.t + (q / m) * segLen;
            const pt = at(t);
            root.at(pt.x, pt.y, pt.z, rot).geo(picketGeo(0.08, 0.95 + (q % 2) * 0.03, 0.022, Math.floor(rnd() * 9)), W, 0, 0.0, 0.035, 1, 1, 1, { ...K, rz: (rnd() - 0.5) * 0.03, detail: 'detail' });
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
        // weiße Heckenblüten zwischen dem Laub
        for (let q = 0; q < 5; q++) if (rnd() < 0.6) kk.geo(hedgeBlossomGeo(), e.b2.leaf, (rnd() - 0.5) * step, 0.5 + rnd() * 0.8, 0.58 * (q % 2 ? 1 : -1), 1, 1, 1, { ...K, rx: (q % 2 ? 1 : -1) * 1.3, ry: rnd() * 6, detail: 'fine' });
      }
      const c = at(len / 2);
      e.ctx.colliders.push(boxCol(c.x, c.z, len / 2 + 0.5, 0.65, rot, c.y, c.y + 1.6, 'prop'));
    }
  }
}
