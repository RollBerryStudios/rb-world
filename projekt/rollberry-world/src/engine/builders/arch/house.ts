import * as THREE from 'three';
import type { BuildingDef } from '../../../data/types';
import { hashString, mulberry32 } from '../../../core/math';
import type { BuildContext } from '../sink';
import { Acc, P, SKIP_NY, SKIP_NZ, SKIP_PY, pick, shade, type Grime, type PO, type V3 } from './mesh';
import { localMats, type LocalMats } from './mats';
import { buildRoof, type RoofInfo, type RoofKind } from './roofs';
import {
  SHUTTER_COLORS, TIMBER_COLORS, doorLeaf, doorway, gutter, layoutBays, prism, quoins, steps, timberFrame, windowAt, wedge, chimney, hangingSign,
  type Bay, type FC,
} from './parts';

export type Side = 'front' | 'right' | 'back' | 'left';
export const SIDES: Side[] = ['front', 'right', 'back', 'left'];

export interface BState {
  def: BuildingDef;
  ctx: BuildContext;
  lm: LocalMats;
  acc: Acc;
  M: THREE.Matrix4;
  rnd: () => number;
  /** min./max. Geländehöhe unter der Grundfläche, Fußbodenhöhe (Sockeloberkante) */
  G: number;
  Gmax: number;
  F: number;
  /** Geländehöhe an lokalen Koordinaten */
  ground(lx: number, lz: number): number;
  toWorld(lx: number, ly: number, lz: number): THREE.Vector3;
  fc: FC;
  topY: number;
  waterLevel: number;
}

let sharedAcc: Acc | null = null;
/** Gemeinsamen Sammler für mehrere Gebäude setzen (Cluster → weniger Drawcalls); null = je Gebäude eigener */
export function useSharedAcc(a: Acc | null): void {
  sharedAcc = a;
}

export function terrainFn(ctx: BuildContext): (x: number, z: number) => number {
  if (ctx.hf) {
    const hf = ctx.hf;
    return (x, z) => hf.heightAt(x, z);
  }
  if (ctx.groundAt) return ctx.groundAt;
  return () => 0;
}

/** Zustand für ein Gebäude; extraFoot: weitere lokale Rechtecke [cx, cz, w, d] für die Sockelhöhe */
export function createState(def: BuildingDef, ctx: BuildContext, extraFoot: [number, number, number, number][] = [], floorLift = 0.3, waterLevel = -0.35): BState {
  const lm = localMats(ctx.mats);
  const M = new THREE.Matrix4().compose(
    new THREE.Vector3(def.pos[0], 0, def.pos[1]),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), def.rot),
    new THREE.Vector3(1, 1, 1),
  );
  const terr = terrainFn(ctx);
  const c = Math.cos(def.rot), sn = Math.sin(def.rot);
  const ground = (lx: number, lz: number) => terr(def.pos[0] + lx * c + lz * sn, def.pos[1] - lx * sn + lz * c);
  let G = Infinity, Gmax = -Infinity;
  const rects: [number, number, number, number][] = [[0, 0, def.size[0], def.size[1]], ...extraFoot];
  for (const [cx, cz, w, d] of rects) {
    const nx = Math.max(2, Math.ceil(w / 0.5)), nz = Math.max(2, Math.ceil(d / 0.5));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const h = ground(cx - w / 2 + (w * i) / nx, cz - d / 2 + (d * j) / nz);
      if (h < G) G = h;
      if (h > Gmax) Gmax = h;
    }
  }
  const rnd = mulberry32(hashString(def.id));
  const acc = sharedAcc ?? new Acc(ctx, M);
  if (sharedAcc) sharedAcc.setBase(M);
  const fc: FC = {
    acc,
    lm,
    glass: ctx.mats.windowGlass(def.lightVariant),
    timber: pick(rnd, TIMBER_COLORS),
    frame: rnd() < 0.45 ? '#e6dcc8' : '#6e4c30',
    shutter: pick(rnd, SHUTTER_COLORS),
    doorColor: pick(rnd, ['#7a5030', '#8a5a34', '#4e7050', '#94482e', '#6a5038', '#466484']),
    rnd,
  };
  return {
    def, ctx, lm, acc, M, rnd, G, Gmax, F: Gmax + floorLift, ground,
    toWorld: (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(M),
    fc,
    topY: Gmax + 3,
    waterLevel,
  };
}

export function sideFrame(side: Side, Wf: number, Df: number): { m: THREE.Matrix4; L: number } {
  switch (side) {
    case 'front': return { m: P(0, 0, Df / 2, 0), L: Wf };
    case 'right': return { m: P(Wf / 2, 0, 0, Math.PI / 2), L: Df };
    case 'back': return { m: P(0, 0, -Df / 2, Math.PI), L: Wf };
    case 'left': return { m: P(-Wf / 2, 0, 0, -Math.PI / 2), L: Df };
  }
}

export type WallKind = 'timber' | 'stone' | 'planks';
export interface FloorSpec { h: number; wall: WallKind; color: string; jz?: number; jx?: number; fancy?: boolean }
export interface HouseSpec {
  W: number;
  D: number;
  floors: FloorSpec[];
  roof: {
    kind: RoofKind | 'none'; pitch: number; ovE: number; ovG: number; t: number; mat: THREE.Material;
    ridge: 'tile' | 'thatch' | 'none'; hipFrac?: number; s?: number; rafterTails?: boolean; barge?: boolean;
  };
  ridgeZ?: boolean;
  gable: WallKind;
  gableColor: string;
  winTarget: number;
  shutters: boolean;
  flowers: boolean;
  door: { w: number; h: number; animated: boolean; stone?: boolean; arched?: boolean; steps?: 'normal' | 'grand' | 'none'; frameColor?: string };
  stoneColor: string;
  plinthColor: string;
  noWindowSides?: Side[];
  /** Fenster nur auf diesen Geschossen (Index) */
  windowFloors?: number[];
  balcony?: boolean;
  /** Dachgaube/Giebelfenster im Giebeldreieck */
  gableWindows?: boolean;
  /** Fassadenbearbeitung überspringen (eigene Front) */
  customFront?: boolean;
  /** Fachwerk der Giebel */
  gableTimber?: boolean;
}

export interface HouseResult {
  y0: number;
  roof: RoofInfo | null;
  roofTop(lx: number, lz: number): number;
  topY: number;
  Wt: number;
  Dt: number;
  floorsY: number[];
  bays: Record<Side, Bay[]>;
}

export function wallMat(lm: LocalMats, k: WallKind): THREE.Material {
  return k === 'stone' ? lm.stone : k === 'planks' ? lm.planks : lm.plaster;
}
export function wallS(k: WallKind): number {
  return k === 'stone' ? 2.4 : k === 'planks' ? 1.7 : 2.2;
}

/** Erdgeschosskörper mit Türnische (für bewegliche Türblätter) */
export function notchedBody(s: BState, mat: THREE.Material, o: PO, W: number, D: number, yb: number, yt: number, x0: number, x1: number, dh: number, depth: number): void {
  const { acc, lm } = s;
  const zf = D / 2, zn = D / 2 - depth;
  const sk = SKIP_NY | SKIP_PY;
  // LOOK: Sockelverfärbung im unteren Wandband
  acc.grimeBoxY(mat, (-W / 2 + x0) / 2, yb, yt, 0, x0 + W / 2, D, { ...o, skip: sk }, GRIME_BAND, GRIME_F);
  acc.grimeBoxY(mat, (x1 + W / 2) / 2, yb, yt, 0, W / 2 - x1, D, { ...o, skip: sk }, GRIME_BAND, GRIME_F);
  acc.grimeBoxY(mat, (x0 + x1) / 2, yb, yt, (zn - D / 2) / 2, x1 - x0, zn + D / 2, { ...o, skip: sk }, GRIME_BAND, GRIME_F);
  acc.box(mat, x1 - x0, yt - yb - dh, depth, P((x0 + x1) / 2, (yb + dh + yt) / 2, (zn + zf) / 2), { ...o, skip: SKIP_PY });
  // dunkle Innenauskleidung
  const e = 0.004;
  const dk: PO = { cast: false };
  acc.poly(lm.dark, [[x0, yb, zn + e], [x1, yb, zn + e], [x1, yb + dh, zn + e], [x0, yb + dh, zn + e]], dk, undefined, [0, 0, 1]);
  acc.poly(lm.dark, [[x0 + e, yb, zn], [x0 + e, yb, zf], [x0 + e, yb + dh, zf], [x0 + e, yb + dh, zn]], dk, undefined, [1, 0, 0]);
  acc.poly(lm.dark, [[x1 - e, yb, zn], [x1 - e, yb, zf], [x1 - e, yb + dh, zf], [x1 - e, yb + dh, zn]], dk, undefined, [-1, 0, 0]);
  acc.poly(lm.dark, [[x0, yb + dh - e, zn], [x1, yb + dh - e, zn], [x1, yb + dh - e, zf], [x0, yb + dh - e, zf]], dk, undefined, [0, -1, 0]);
  acc.poly(lm.plain, [[x0, yb + e, zn], [x1, yb + e, zn], [x1, yb + e, zf], [x0, yb + e, zf]], { color: '#3a2a1c' }, undefined, [0, 1, 0]);
}

/** Bewegliches Türblatt mit Drehpunkt am Scharnier (links von außen gesehen), öffnet nach innen */
export function animatedDoor(s: BState, lx: number, ly: number, lz: number, w: number, h: number, extraRot = 0, arched = false): void {
  const dyn = new Acc(null);
  doorLeaf(dyn, s.lm, w, h, s.fc.doorColor, s.rnd, arched);
  const leaf = dyn.toGroup('door-leaf');
  const parent = new THREE.Group();
  parent.name = `door-frame:${s.def.id}`;
  parent.position.copy(s.toWorld(lx, ly, lz));
  parent.rotation.y = s.def.rot + extraRot;
  const pivot = new THREE.Group();
  pivot.name = `door:${s.def.id}`;
  pivot.add(leaf);
  parent.add(pivot);
  s.ctx.root.add(parent);
  s.ctx.doors[s.def.id] = { pivot, openAngle: 1.7 };
}

/** LOOK: Höhe und Stärke der Sockelverfärbung (Spritzwasser, Erde) am Erdgeschoss */
export const GRIME_BAND = 0.75;
export const GRIME_F = 0.68;
/** Sockel: zum Boden hin dunkler */
export function plinthGrime(s: BState): Grime {
  return { y0: s.G, y1: s.F + 0.15, f: 0.68 };
}

export function buildHouse(s: BState, h: HouseSpec): HouseResult {
  const { acc, lm, def, fc } = s;
  const W = h.W, D = h.D;
  acc.boxY(lm.stone, 0, s.G - 0.6, s.F, 0, W + 0.16, D + 0.16, { color: h.plinthColor, s: 2.2, skip: SKIP_NY, grime: plinthGrime(s) });
  const doorX = def.door.offset;
  const bays: Record<Side, Bay[]> = {
    front: layoutBays(W, h.winTarget, { x: doorX, w: h.door.w }),
    back: layoutBays(W, h.winTarget, undefined, true),
    right: layoutBays(D, h.winTarget),
    left: layoutBays(D, h.winTarget),
  };
  let y = s.F;
  let Wt = W, Dt = D;
  const floorsY: number[] = [];
  for (let i = 0; i < h.floors.length; i++) {
    const fl = h.floors[i];
    const jz = i > 0 ? fl.jz ?? 0 : 0, jx = i > 0 ? fl.jx ?? 0 : 0;
    const Wf = W + 2 * jx, Df = D + 2 * jz;
    const yb = y, yt = y + fl.h;
    floorsY.push(yb);
    const mat = wallMat(lm, fl.wall);
    const wo: PO = { color: fl.color, s: wallS(fl.wall) };
    if (i === 0 && h.door.animated) {
      notchedBody(s, mat, wo, Wf, Df, yb, yt, doorX - h.door.w / 2, doorX + h.door.w / 2, h.door.h, Math.min(h.door.w + 0.2, D - 1));
    } else if (i === 0) {
      acc.grimeBoxY(mat, 0, yb, yt, 0, Wf, Df, { ...wo, skip: SKIP_NY | SKIP_PY }, GRIME_BAND, GRIME_F);
    } else {
      acc.boxY(mat, 0, yb, yt, 0, Wf, Df, { ...wo, skip: SKIP_PY });
    }
    // Balkenköpfe unter der Auskragung (Feinteile)
    const bh: PO = { color: fc.timber, s: 1, detail: 'fine' };
    if (jz > 0) {
      for (const sz of [1, -1]) {
        for (let x = -W / 2 + 0.25; x <= W / 2 - 0.2; x += 0.6) {
          acc.boxAt(lm.wood, x, yb - 0.08, sz * (D / 2 + jz / 2 - 0.02), 0.13, 0.16, jz + 0.08, bh);
        }
      }
    }
    if (jx > 0) {
      for (const sx of [1, -1]) {
        for (let z = -D / 2 + 0.3; z <= D / 2 - 0.2; z += 0.6) {
          acc.boxAt(lm.wood, sx * (W / 2 + jx / 2 - 0.02), yb - 0.08, z, jx + 0.08, 0.16, 0.13, bh);
        }
      }
    }
    for (const side of SIDES) {
      if (side === 'front' && h.customFront && i === 0) continue;
      const { m, L } = sideFrame(side, Wf, Df);
      const bs = bays[side].map((b) => ({ ...b }));
      if (i > 0) for (const b of bs) if (b.kind === 'door') { b.kind = 'window'; b.wasDoor = true; }
      bs[0].x0 = -L / 2;
      bs[bs.length - 1].x1 = L / 2;
      acc.in(m, () => decorateFacade(s, h, i, side, L, yb, yt, bs));
    }
    y = yt;
    Wt = Wf;
    Dt = Df;
  }
  const y0 = y;

  // Eingangsstufen
  if (h.door.steps !== 'none') {
    const grand = h.door.steps === 'grand';
    acc.in(P(0, 0, D / 2), () => {
      steps(acc, grand ? lm.ashlar : lm.stone, doorX, 0, h.door.w + (grand ? 2.6 : 0.6), s.F, (x, z) => s.ground(x, z + D / 2), { color: grand ? '#cfc8ba' : shade(h.plinthColor, 1.05), s: 1.4 });
    });
  }

  // Dach
  let roof: RoofInfo | null = null;
  let roofTop = (_x: number, _z: number) => y0;
  let topY = y0;
  if (h.roof.kind !== 'none') {
    const rW = h.ridgeZ ? Dt : Wt, rD = h.ridgeZ ? Wt : Dt;
    const rk = h.roof.kind;
    acc.push(P(0, 0, 0, h.ridgeZ ? Math.PI / 2 : 0));
    const info = buildRoof(acc, h.roof.mat, { kind: rk, W: rW, D: rD, y0, pitch: h.roof.pitch, ovE: h.roof.ovE, ovG: h.roof.ovG, t: h.roof.t, hipFrac: h.roof.hipFrac, s: h.roof.s },
      { ridge: h.roof.ridge, barge: h.roof.barge ? { mat: lm.wood, color: fc.timber } : undefined });
    if (h.roof.rafterTails) {
      const tp = Math.tan(h.roof.pitch);
      for (const sz of [1, -1]) {
        for (let x = -rW / 2 + 0.25; x <= rW / 2 - 0.2; x += 0.75) {
          const za = rD / 2 - 0.15, zb = rD / 2 + h.roof.ovE - 0.1;
          const ya = y0 + (rD / 2 - za) * tp - 0.1, yb = y0 + (rD / 2 - zb) * tp - 0.1;
          acc.beam(lm.wood, [x, ya, sz * za], [x, yb, sz * zb], 0.1, 0.14, { color: fc.timber, detail: 'fine' });
        }
      }
    }
    // LOOK: Traufrinnen mit Fallrohr an beiden Traufseiten (Ziegel/Schiefer; nicht bei Stroh)
    if ((rk === 'gable' || rk === 'hip') && h.roof.ridge === 'tile') {
      const th = h.ridgeZ ? Math.PI / 2 : 0;
      const Zr = rD / 2 + h.roof.ovE;
      const Xr = rk === 'hip' ? rW / 2 + h.roof.ovE : rW / 2 + h.roof.ovG;
      const lowHalf = h.ridgeZ ? W / 2 : D / 2;
      const latHalf = h.ridgeZ ? D / 2 : W / 2;
      for (const sz of [1, -1]) {
        const rot = th + (sz < 0 ? Math.PI : 0);
        const c = Math.cos(rot), sn = Math.sin(rot);
        const gnd = (x: number, z: number) => s.ground(x * c + z * sn, -x * sn + z * c);
        const jetty = floorsY.length > 1 && rD / 2 - lowHalf > 0.05 ? floorsY[1] : null;
        acc.in(P(0, 0, 0, sz < 0 ? Math.PI : 0), () =>
          gutter(acc, lm, Xr, info.ye, Zr + 0.02, rD / 2, fc.timber, sz > 0 ? latHalf - 0.12 : -(latHalf - 0.12), gnd, jetty !== null ? { y: jetty, z: lowHalf } : null));
      }
    }
    acc.pop();
    roof = info;
    roofTop = h.ridgeZ ? (lx, lz) => info.top(-lz, lx) : (lx, lz) => info.top(lx, lz);
    topY = info.yTop;

    // Giebel
    if (rk === 'gable' || rk === 'halfhip') {
      const gSides: Side[] = h.ridgeZ ? ['front', 'back'] : ['right', 'left'];
      for (const side of gSides) {
        const { m, L } = sideFrame(side, Wt, Dt);
        const under = (x: number) => info.under(rW / 2 - 1e-3, x);
        const xs = new Set<number>([-L / 2, 0, L / 2]);
        if (rk === 'halfhip') {
          const zb = (h.roof.hipFrac ?? 0.4) * (rD / 2) - h.roof.ovG;
          if (zb > 0.01 && zb < L / 2) { xs.add(zb); xs.add(-zb); }
        }
        const top = [...xs].sort((a, b) => b - a).map((x) => [x, under(x)] as [number, number]);
        const raw: [number, number][] = [[-L / 2, y0], [L / 2, y0], ...top];
        const poly = raw.filter((p, i, a) => {
          const q = a[(i + a.length - 1) % a.length];
          return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
        });
        acc.in(m, () => {
          prism(acc, wallMat(lm, h.gable), poly, -0.35, 0, { color: h.gableColor, s: wallS(h.gable) });
          decorateGable(s, h, L, y0, under, gSides.indexOf(side) === 0 || side === 'front');
        });
      }
    }
  }
  if (def.chimneys) {
    for (const [cx, cz] of def.chimneys) {
      const rt = roofTop(cx, cz);
      const top = Math.max(rt + 0.9, Math.min(topY + 0.5, rt + 1.6));
      const size = def.id === 'house_baecker' ? 0.75 : 0.62;
      const col = def.style === 'stone' ? '#b8b0a4' : pick(s.rnd, ['#b8aa98', '#c0a890', '#a89c8c']);
      const t = chimney(acc, lm, cx, cz, y0 - 1.2, top, size, col);
      s.ctx.smoke.push({ pos: s.toWorld(cx, t + 0.1, cz), scale: def.id === 'house_baecker' ? 1.2 : 0.9 + s.rnd() * 0.3 });
      topY = Math.max(topY, t);
    }
  }
  s.topY = Math.max(s.topY, topY);
  return { y0, roof, roofTop, topY, Wt, Dt, floorsY, bays };
}

function decorateFacade(s: BState, h: HouseSpec, i: number, side: Side, L: number, yb: number, yt: number, bays: Bay[]): void {
  const f = s.fc;
  const fl = h.floors[i];
  const groundFl = i === 0;
  const stone = fl.wall === 'stone';
  const sillY = yb + (groundFl ? (stone ? 1.0 : 0.95) : 0.8);
  const winH = groundFl ? (stone ? 1.15 : 1.12) : Math.min(1.05, fl.h - 1.45);
  const headY = groundFl ? Math.max(yb + h.door.h + 0.03, sillY + winH) : sillY + winH;
  const doorBay = side === 'front' && groundFl ? bays.find((b) => b.kind === 'door') : undefined;
  const flowers = h.flowers && side !== 'back';
  const noWin = (h.noWindowSides?.includes(side) ?? false) || (h.windowFloors !== undefined && !h.windowFloors.includes(i));
  if (fl.wall === 'timber') {
    timberFrame(f, bays, { yb, yt, sillY, headY, door: doorBay ? { x0: doorBay.x0, x1: doorBay.x1 } : undefined, fancy: fl.fancy });
  } else if (stone) {
    quoins(f, L, yb, yt, h.stoneColor);
    // Gurtgesims oben
    f.acc.boxAt(s.lm.ashlar, 0, yt - 0.08, 0.03, L + 0.04, 0.16, 0.1, { color: h.stoneColor, s: 1.4, detail: 'detail', cast: false });
  } else {
    // Bretterwand: Eckständer, Riegel
    f.acc.lvl('detail', () => {
      for (const sx of [-1, 1]) f.acc.boxAt(s.lm.wood, sx * (L / 2 - 0.1), (yb + yt) / 2, 0.02, 0.2, yt - yb, 0.1, { color: f.timber });
      f.acc.boxAt(s.lm.wood, 0, yt - 0.1, 0.02, L, 0.2, 0.1, { color: f.timber });
      f.acc.boxAt(s.lm.wood, 0, yb + 0.1, 0.02, L, 0.2, 0.1, { color: f.timber });
    }, false);
  }
  if (!noWin) {
    for (const b of bays) {
      const bw = b.x1 - b.x0;
      const cx = (b.x0 + b.x1) / 2;
      if (b.wasDoor && h.balcony) {
        // Balkontür
        const w = Math.min(1.0, bw - 0.36);
        windowAt(f, cx, yb + 0.08, w, Math.min(2.0, fl.h - 0.55), { shutters: false });
        continue;
      }
      if (b.kind !== 'window') continue;
      const w = Math.min(stone ? 0.9 : fl.wall === 'planks' ? 0.7 : 1.0, bw - 0.36);
      if (w < 0.4) continue;
      const hh = fl.wall === 'planks' ? Math.min(winH, 0.8) : winH;
      windowAt(f, cx, sillY + (fl.wall === 'planks' ? 0.15 : 0), w, hh, { shutters: h.shutters, flowers, stone, stoneColor: h.stoneColor, sill: stone ? 'stone' : 'wood' });
    }
  }
  if (doorBay) {
    const dx = s.def.door.offset;
    doorway(f, dx, yb, h.door.w, h.door.h, {
      stone: h.door.stone ?? stone, stoneColor: h.stoneColor, arched: h.door.arched, staticLeaf: !h.door.animated, recess: 0.03, frameColor: h.door.frameColor,
    });
    if (h.door.animated) {
      // Front-Fassade: Rahmen = Gebäudekoordinaten verschoben um D/2
      animatedDoor(s, dx - h.door.w / 2 + 0.02, yb, h.D / 2 - 0.06, h.door.w - 0.04, h.door.h - 0.02, 0, h.door.arched);
    }
  }
}

function decorateGable(s: BState, h: HouseSpec, L: number, y0: number, under: (x: number) => number, primary: boolean): void {
  const { acc, lm, fc } = s;
  const apex = under(0);
  const rise = apex - y0;
  if (h.gable === 'timber' && h.gableTimber !== false) {
    const tc: PO = { color: fc.timber, s: 1.2, detail: 'near', cast: false };
    const z = 0.012, d = 0.1;
    acc.boxAt(lm.wood, 0, y0 + 0.1, z, L, 0.2, d, tc);
    // Ortgangsparren
    acc.beam(lm.wood, [-L / 2 + 0.05, y0 + 0.05, z], [0, apex - 0.12, z], 0.2, d, tc, [0, 0, 1]);
    acc.beam(lm.wood, [L / 2 - 0.05, y0 + 0.05, z], [0, apex - 0.12, z], 0.2, d, tc, [0, 0, 1]);
    // Firstständer + Kehlbalken
    acc.boxY(lm.wood, 0, y0 + 0.2, apex - 0.15, z, 0.18, d, tc);
    const yc = y0 + rise * 0.48;
    const half = (x: number) => under(x) - yc;
    let xc = L / 2;
    for (let k = 0; k < 30 && half(xc) < 0; k++) xc -= L / 60;
    acc.boxAt(lm.wood, 0, yc, z, xc * 2, 0.16, d, tc);
    // Ständer bei ±L/4
    const xp = L / 4;
    const yp = Math.min(yc, under(xp) - 0.15);
    for (const sx of [-1, 1]) {
      acc.boxY(lm.wood, sx * xp, y0 + 0.2, yp, z, 0.17, d, tc);
      acc.beam(lm.wood, [sx * (L / 2 - 0.25), y0 + 0.2, z], [sx * (xp + 0.08), Math.min(yp, y0 + rise * 0.38), z], 0.14, d * 0.9, tc, [0, 0, 1]);
      if (rise > 2.6) acc.beam(lm.wood, [sx * 0.1, yc + 0.08, z], [sx * xc * 0.7, Math.min(under(xc * 0.7) - 0.1, yc + rise * 0.3), z], 0.12, d * 0.9, tc, [0, 0, 1]);
    }
    // Giebelfenster
    if (h.gableWindows !== false && rise > 2.2) {
      const wh = Math.min(0.85, yc - y0 - 0.55);
      if (wh > 0.4) for (const sx of [-1, 1]) windowAt(fc, sx * xp * 0.5, y0 + 0.38, Math.min(0.5, xp * 0.62), wh, { shutters: false });
    }
  } else if (h.gable === 'stone') {
    if (rise > 1.6) {
      // Rundfenster / Luke
      const r = 0.32;
      const yc = y0 + rise * 0.42;
      const n = 10;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        acc.boxAt(lm.ashlar, Math.cos(a) * (r + 0.1), yc + Math.sin(a) * (r + 0.1), 0.03, 0.2, (2 * Math.PI * (r + 0.1)) / n, 0.1, { color: h.stoneColor, s: 1, detail: 'detail', cast: false }, 0, 0, a);
      }
      acc.geo(primary ? fc.glass : lm.dark, circleGeo(r), P(0, yc, 0.01), { uv: 'keep' });
    }
  } else {
    // Bretter-Giebel: Deckleisten + Lüftungsluke
    for (let x = -L / 2 + 0.3; x < L / 2 - 0.2; x += 0.55) {
      const top = under(x) - 0.08;
      if (top - y0 < 0.25) continue;
      acc.boxY(lm.wood, x, y0, top, 0.015, 0.06, 0.03, { color: shade(fc.timber, 1.2), detail: 'detail', cast: false });
    }
    if (rise > 1.8) {
      const yc = y0 + rise * 0.4;
      acc.boxAt(lm.dark, 0, yc, 0.004, 0.6, 0.6, 0.01, {});
      acc.boxAt(lm.wood, 0, yc + 0.34, 0.03, 0.8, 0.08, 0.06, { color: fc.timber, detail: 'detail', cast: false });
      acc.boxAt(lm.wood, 0, yc - 0.34, 0.03, 0.8, 0.08, 0.06, { color: fc.timber, detail: 'detail', cast: false });
    }
  }
}

const circleCache = new Map<number, THREE.BufferGeometry>();
export function circleGeo(r: number): THREE.BufferGeometry {
  let g = circleCache.get(r);
  if (!g) {
    g = new THREE.CircleGeometry(r, 16);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 2.4, uv.getY(i) * r * 2.4);
    circleCache.set(r, g);
  }
  return g;
}

/** Collider + Gebäude-Box */
export function pushCollider(s: BState, lx: number, lz: number, w: number, d: number, y1: number, id = s.def.id, tag = 'building'): void {
  const c = s.toWorld(lx, 0, lz);
  s.ctx.colliders.push({ kind: 'box', x: c.x, z: c.z, hw: w / 2, hd: d / 2, rot: s.def.rot, y0: s.G, y1, id, tag });
}

/** Anbau (Pultdach/Satteldach) an einer Seite des Hauptbaus */
export function buildAnnex(s: BState, a: NonNullable<BuildingDef['annexes']>[number], idx: number, wall: WallKind, wallColor: string, mainY0: number, open = false): { frame: THREE.Matrix4; Wa: number; Da: number; yTop: number } {
  const { acc, lm, def, fc } = s;
  const [ax, az] = a.pos;
  const W = def.size[0];
  let rot = 0, Wa = a.size[0], Da = a.size[1];
  if (Math.abs(ax) - a.size[0] / 2 >= W / 2 - 0.05) { rot = ax > 0 ? Math.PI / 2 : -Math.PI / 2; Wa = a.size[1]; Da = a.size[0]; }
  else if (az < 0) rot = Math.PI;
  const frame = P(ax, 0, az, rot);
  const ha = a.height;
  let yTop = s.F + ha;
  acc.in(frame, () => {
    acc.boxY(lm.stone, 0, s.G - 0.5, s.F, 0, Wa + 0.14, Da + 0.1, { color: shade('#a89e8e', 0.95), s: 2.2, skip: SKIP_NY, grime: plinthGrime(s) });
    const mat = wallMat(lm, wall);
    const wo: PO = { color: wallColor, s: wallS(wall) };
    const kind = a.roof === 'lean' || a.roof === 'none' ? 'lean' : a.roof === 'cone' ? 'pyramid' : a.roof === 'hip' ? 'hip' : 'gable';
    const pitch = kind === 'lean' ? Math.min(0.42, Math.atan(Math.max(0.3, mainY0 - 0.25 - (s.F + ha)) / Da)) : 0.7;
    const rise = kind === 'lean' ? Da * Math.tan(pitch) : 0;
    if (!open) {
      acc.grimeBoxY(mat, 0, s.F, s.F + ha, 0, Wa, Da, { ...wo, skip: SKIP_NY | SKIP_PY | SKIP_NZ }, GRIME_BAND, GRIME_F);
      if (rise > 0.02) wedge(acc, mat, Wa, rise, Da, P(0, s.F + ha, 0), wo);
      // Vorderseite gestalten
      acc.in(P(0, 0, Da / 2), () => {
        const bays = layoutBays(Wa, 1.5, { x: 0, w: 1.0 });
        if (wall === 'timber') timberFrame(fc, bays, { yb: s.F, yt: s.F + ha, sillY: s.F + 1.0, headY: s.F + 2.05, door: { x0: -0.62, x1: 0.62 } });
        else if (wall === 'planks') {
          for (const sx of [-1, 1]) acc.boxAt(lm.wood, sx * (Wa / 2 - 0.1), s.F + ha / 2, 0.02, 0.18, ha, 0.1, { color: fc.timber });
        } else quoins(fc, Wa, s.F, s.F + ha, '#cfc6b6');
        doorway(fc, 0, s.F, 0.95, 1.95, { staticLeaf: true });
        if (Wa > 3.4) windowAt(fc, Wa / 2 - 0.95, s.F + 1.0, 0.6, 0.75, { shutters: true });
      });
      for (const sx of [-1, 1]) {
        acc.in(P(sx * Wa / 2, 0, 0, sx * Math.PI / 2), () => {
          if (wall === 'timber') {
            const bays = layoutBays(Da, 1.5);
            timberFrame(fc, bays, { yb: s.F, yt: s.F + ha, sillY: s.F + 1.0, headY: s.F + 2.05 });
          }
        });
      }
    }
    if (kind === 'lean') {
      buildRoof(acc, def.roofColor === 'thatch' ? lm.thatch : s.ctx.mats.roof(def.roofColor), { kind: 'lean', W: Wa, D: Da, y0: s.F + ha + rise, pitch, ovE: 0.45, ovG: 0.25, t: def.roofColor === 'thatch' ? 0.3 : 0.12, s: def.roofColor === 'thatch' ? 2.4 : def.roofColor === 'slate' ? 2 : 1.6 });
      yTop = s.F + ha + rise + 0.3;
    } else {
      const info = buildRoof(acc, def.roofColor === 'thatch' ? lm.thatch : s.ctx.mats.roof(def.roofColor), { kind, W: Wa, D: Da, y0: s.F + ha, pitch, ovE: 0.4, ovG: 0.3, t: 0.13 }, { ridge: 'tile' });
      yTop = info.yTop;
      if (kind === 'gable') {
        for (const sx of [-1, 1]) {
          acc.in(P(sx * Wa / 2, 0, 0, sx * Math.PI / 2), () => {
            const L = Da;
            const ap = info.under(Wa / 2 - 0.001, 0);
            prism(acc, wallMat(lm, wall), [[-L / 2, s.F + ha], [L / 2, s.F + ha], [0, ap]], -0.3, 0, { color: wallColor, s: wallS(wall) });
          });
        }
      }
    }
  });
  const c = s.toWorld(ax, 0, az);
  s.ctx.colliders.push({ kind: 'box', x: c.x, z: c.z, hw: a.size[0] / 2, hd: a.size[1] / 2, rot: def.rot, y0: s.G, y1: yTop, id: `${def.id}.annex${idx}`, tag: 'building' });
  return { frame, Wa, Da, yTop };
}

export { hangingSign };
export type { V3 };
