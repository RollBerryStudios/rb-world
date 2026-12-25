import * as THREE from 'three';
import type { BuildingDef, RegionDef } from '../../data/types';
import type { BuildContext } from './sink';
import { Acc, P, PS, SKIP_NY, SKIP_PY, cylGeo, icoGeo, mix, shade, sphereGeo, type PO, type V3 } from './arch/mesh';
import { buildRoof } from './arch/roofs';
import { localMats } from './arch/mats';
import { doorway, flowerBox, hangingSign, housePlaque, prism, slit, steps, wallLantern, wedge, windowAt, chimney, type FC } from './arch/parts';
import { HOUSE_EMBLEMS } from './arch/mats';
import { ashlarBlock, hewn, hewnBeam, houseTone, roundOpening, sstep, stoneBox, wallPanel, type Opening } from './arch/near';
import { ivy } from './arch/plants';
import { coneTiles } from './arch/roofs_near';
import { hashString } from '../../core/math';
import {
  GRIME_BAND, GRIME_F, animatedDoor, buildAnnex, buildHouse, circleGeo, createState, notchedBody, plinthGrime, pushCollider, roofNearOf, sideFrame, useSharedAcc, type BState, type FloorSpec, type HouseResult,
  type HouseSpec,
} from './arch/house';

/**
 * Teil B1 – alle Gebäude einer Region (Fachwerk, Stein, Tempel, Türme, Mühle, Scheune …).
 * Statische Geometrie → ctx.sink (pro Material zusammengeführt); Türblätter mit Innenraum → ctx.doors;
 * Wasserrad → ctx.updaters; Schornsteine → ctx.smoke; Esse → ctx.lights (kind 'forge').
 */
export function buildBuildings(region: RegionDef, ctx: BuildContext): void {
  for (const _ of buildBuildingsSteps(region, ctx));
}

/**
 * Gebäude einzeln bauen – Generator: nach jedem Gebäude kann der Aufrufer die Arbeit unterbrechen (Ladeanzeige
 * aktualisieren, Eingaben verarbeiten). Liefert den Anteil fertiger Gebäude (0 … 1).
 */
export function* buildBuildingsSteps(region: RegionDef, ctx: BuildContext): Generator<number> {
  const wl = region.terrain.waterLevel;
  // Ein Sammler für alle Gebäude, nach jedem Gebäude geleert: jedes Gebäude landet geschlossen in EINER
  // Detailzelle (Bezugspunkt = Gebäudemitte); die Sink führt danach je Material zusammen (wenige Drawcalls).
  const acc = new Acc(ctx);
  useSharedAcc(acc);
  let done = 0;
  for (const b of region.buildings) {
    acc.anchor = new THREE.Vector3(b.pos[0], 0, b.pos[1]);
    try {
      buildOne(b, ctx, wl);
    } catch (e) {
      console.error(`[buildings] Gebäude ${b.id} fehlgeschlagen`, e);
    }
    acc.flush();
    yield (++done) / region.buildings.length;
  }
  acc.anchor = null;
  useSharedAcc(null);
}

function buildOne(def: BuildingDef, ctx: BuildContext, wl: number): void {
  switch (def.style) {
    case 'temple': return buildTemple(def, ctx, wl);
    case 'tower': return buildWatchtower(def, ctx, wl);
    case 'granary': return buildGranary(def, ctx, wl);
    case 'stable': return buildStable(def, ctx, wl);
    default: return buildGenericHouse(def, ctx, wl);
  }
}

// ───────────────────────── Dachparameter ─────────────────────────

function roofMat(ctx: BuildContext, kind: BuildingDef['roofColor']): THREE.MeshStandardMaterial {
  return kind === 'thatch' ? localMats(ctx.mats).thatch : ctx.mats.roof(kind);
}

function roofParams(def: BuildingDef, ctx: BuildContext): HouseSpec['roof'] {
  const mat = roofMat(ctx, def.roofColor);
  const slate = def.roofColor === 'slate';
  if (def.roof === 'thatch' || def.roofColor === 'thatch') {
    return { kind: 'halfhip', pitch: 0.9, ovE: 0.6, ovG: 0.42, t: 0.36, mat, ridge: 'thatch', hipFrac: 0.46, s: 2.4 };
  }
  if (def.roof === 'hip') return { kind: 'hip', pitch: 0.68, ovE: 0.55, ovG: 0.55, t: 0.14, mat, ridge: 'tile', s: slate ? 1.9 : 1.6, rafterTails: false };
  if (def.roof === 'none') return { kind: 'none', pitch: 0, ovE: 0, ovG: 0, t: 0, mat, ridge: 'none' };
  return {
    kind: 'gable', pitch: def.style === 'barn' ? 0.8 : slate ? 0.68 : 0.76, ovE: 0.5, ovG: 0.36, t: 0.14, mat, ridge: 'tile',
    s: slate ? 1.9 : 1.6, rafterTails: true, barge: true,
  };
}

const STONE_LIGHT = '#d6cdbd';
const PLINTH = '#b4ab9c';

// ───────────────────────── Fachwerk-/Steinhäuser ─────────────────────────

function buildGenericHouse(def: BuildingDef, ctx: BuildContext, wl: number): void {
  const extra: [number, number, number, number][] = (def.annexes ?? []).map((a) => [a.pos[0], a.pos[1], a.size[0], a.size[1]]);
  const s = createState(def, ctx, extra, 0.3, wl);
  const ex = new Set(def.extras ?? []);
  const W = def.size[0], D = def.size[1];
  const roof = roofParams(def, ctx);
  const floors: FloorSpec[] = [];
  const style = def.style;
  const stoneTint = style === 'stone' ? mix(def.wallColor, '#ffffff', 0.72) : STONE_LIGHT;
  let gable: HouseSpec['gable'] = 'timber';
  let winTarget = 1.5;
  const fancy = def.floors > 1 && s.rnd() < 0.75;
  if (style === 'timber') {
    for (let i = 0; i < def.floors; i++) floors.push(i === 0 ? { h: def.floors === 1 ? 3.0 : 2.9, wall: 'timber', color: def.wallColor } : { h: 2.6, wall: 'timber', color: def.wallColor, jz: 0.36, jx: 0.12, fancy });
  } else if (style === 'timber_stone' || style === 'mill') {
    for (let i = 0; i < def.floors; i++) {
      floors.push(i === 0
        ? { h: style === 'mill' ? 3.2 : 3.0, wall: 'stone', color: style === 'mill' ? '#c8beae' : stoneTint }
        : { h: 2.6, wall: 'timber', color: def.wallColor, jz: 0.32, jx: 0.1, fancy });
    }
  } else if (style === 'stone') {
    for (let i = 0; i < def.floors; i++) floors.push({ h: i === 0 ? 3.3 : 2.8, wall: 'stone', color: stoneTint });
    gable = 'stone';
    winTarget = 2.2;
  } else if (style === 'hut') {
    floors.push({ h: 2.5, wall: 'planks', color: mix(def.wallColor, '#ffffff', 0.22) });
    gable = 'planks';
    winTarget = 1.8;
  } else if (style === 'barn') {
    floors.push({ h: 4.3, wall: 'planks', color: mix(def.wallColor, '#ffffff', 0.3) });
    gable = 'planks';
    winTarget = 3;
  }
  const animated = !!def.door.interior;
  const isBarn = style === 'barn';
  const spec: HouseSpec = {
    W, D, floors, roof, gable,
    gableColor: gable === 'stone' ? stoneTint : gable === 'planks' ? floors[0].color : def.wallColor,
    winTarget,
    shutters: style !== 'barn' && def.id !== 'smithy',
    flowers: ex.has('flower_boxes'),
    door: {
      w: def.id === 'smithy' ? 1.5 : isBarn ? 3.4 : 1.15,
      h: def.id === 'smithy' ? 2.5 : isBarn ? 3.5 : 2.1,
      animated,
      stone: style === 'stone' || ((style === 'timber_stone' || style === 'mill') && true),
      arched: def.id === 'house_thorgrim' || def.id === 'townhall',
      steps: isBarn ? 'none' : ex.has('steps') ? 'grand' : 'normal',
    },
    stoneColor: style === 'stone' ? shade(stoneTint, 1.1) : '#d8d0c0',
    plinthColor: PLINTH,
    balcony: ex.has('balcony'),
    customFront: isBarn,
    windowFloors: isBarn ? [] : undefined,
    gableWindows: style !== 'barn',
  };
  const res = buildHouse(s, spec);

  // Anbauten
  (def.annexes ?? []).forEach((a, i) => {
    if (ex.has('forge_annex') && i === 0) forgeAnnex(s, a, i, res);
    else buildAnnex(s, a, i, style === 'stone' ? 'stone' : style === 'hut' || style === 'barn' ? 'planks' : 'timber', style === 'stone' ? stoneTint : def.wallColor, res.y0);
  });

  if (ex.has('balcony') || ex.has('porch')) balconyPorch(s, spec, res, ex.has('balcony'));
  if (ex.has('water_wheel')) waterWheel(s);
  if (ex.has('dovecote')) dovecote(s);
  if (ex.has('tower')) roofTurret(s, res);
  if (isBarn) barnFront(s, spec, res);
  if (def.sign?.icon === 'mortar') herbBundles(s, res);
  if (def.sign?.icon === 'sack') awning(s, res);
  if (def.id === 'house_baecker') breadOven(s);
  if (def.style === 'hut') hutDetails(s);
  if (def.sign) signFor(s, spec, res);
  doorDecor(s, spec);

  pushCollider(s, 0, 0, W, D, Math.max(s.topY, res.topY));
}

/** LOOK: Hauszeichen über der Haustür (Häuser ohne Ladenschild) und Wandlaterne neben begehbaren Türen */
function doorDecor(s: BState, spec: HouseSpec): void {
  const def = s.def;
  if (def.style === 'barn') return;
  const dx = def.door.offset;
  const stone = spec.door.stone ?? false;
  const D = def.size[1];
  s.acc.in(P(0, 0, D / 2), () => {
    if (!def.sign && !spec.door.arched) {
      const icon = HOUSE_EMBLEMS[hashString(def.id) % HOUSE_EMBLEMS.length];
      const y = s.F + spec.door.h + (stone ? 0.36 : 0.26) + 0.15;
      if (y + 0.2 < s.F + spec.floors[0].h - 0.22) housePlaque(s.fc, dx, y, icon, 0.42, 0.3);
    }
    if (spec.door.animated) {
      const side = def.sign ? (dx > 0.3 ? 1 : -1) : 1;
      const x = dx + side * (spec.door.w / 2 + (stone ? 0.24 : 0.08));
      wallLantern(s.fc, s.ctx.mats.lanternGlass, x, s.F + Math.min(1.9, spec.door.h * 0.8));
    }
  });
}

/** Aushängeschild neben der Tür (Seite mit mehr Platz) */
function signFor(s: BState, spec: HouseSpec, res: HouseResult): void {
  const def = s.def;
  if (!def.sign) return;
  const W = def.size[0];
  const dx = def.door.offset;
  const side = dx > 0.3 ? -1 : 1;
  let x = dx + side * (spec.door.w / 2 + 0.75);
  // an den nächsten Ständer rücken
  const posts = [res.bays.front[0].x0, ...res.bays.front.map((b) => b.x1)];
  let best = x;
  let bd = Infinity;
  for (const p of posts) {
    const d = Math.abs(p - x);
    if (d < bd && Math.abs(p) < W / 2 - 0.3) { bd = d; best = p; }
  }
  if (bd < 0.7) x = best;
  const y = s.F + (def.floors > 1 ? spec.floors[0].h - 0.18 : Math.min(2.75, spec.floors[0].h - 0.2));
  s.acc.in(P(0, 0, def.size[1] / 2), () => hangingSign(s.fc, x, y, def.sign!.icon));
}

// ───────────────────────── Balkon / Vordach (Taverne) ─────────────────────────

function balconyPorch(s: BState, spec: HouseSpec, res: HouseResult, balcony: boolean): void {
  const { acc, lm, fc, def } = s;
  const D = def.size[1];
  const dx = def.door.offset;
  const tc: PO = { color: fc.timber };
  if (balcony && res.floorsY.length > 1) {
    const yb1 = res.floorsY[1];
    const bw = 4.8, z0 = D / 2, z1 = D / 2 + 1.85;
    const x0 = dx - bw / 2, x1 = dx + bw / 2;
    const jz = spec.floors[1].jz ?? 0;
    acc.boxY(lm.planks, dx, yb1 - 0.12, yb1, (z0 + z1) / 2, bw, z1 - z0, { color: '#8a6440', uv: 'face', s: 1.2 });
    // Unterzüge + Kopfbalken
    for (let x = x0 + 0.2; x <= x1 - 0.1; x += 0.6) acc.boxAt(lm.wood, x, yb1 - 0.2, (z0 + z1) / 2, 0.12, 0.16, z1 - z0, { ...tc, detail: 'detail' });
    beamNF(acc, lm.wood, [x0 - 0.12, yb1 - 0.32, z1 - 0.12], [x1 + 0.12, yb1 - 0.32, z1 - 0.12], 0.2, 0.22, fc.timber);
    // Stützen mit Kopfbändern
    for (const sx of [-1, 1]) {
      const px = dx + sx * (bw / 2 - 0.15), pz = z1 - 0.12;
      const g = s.ground(px, pz);
      stonePier(acc, lm.ashlar, px, g - 0.2, g + 0.25, pz, 0.38, 0.38, { color: '#b9ae9c', s: 1.2 });
      postNF(acc, lm.wood, px, g + 0.25, yb1 - 0.43, pz, 0.23, fc.timber);
      beamNF(acc, lm.wood, [px, yb1 - 1.2, pz], [px - sx * 0.8, yb1 - 0.42, pz], 0.12, 0.14, fc.timber, [0, 0, 1]);
      beamNF(acc, lm.wood, [px, yb1 - 1.2, pz], [px, yb1 - 0.42, pz - 0.8], 0.12, 0.14, fc.timber, [1, 0, 0]);
      const c = s.toWorld(px, 0, pz);
      s.ctx.colliders.push({ kind: 'circle', x: c.x, z: c.z, r: 0.2, y0: s.G, y1: yb1, id: `${def.id}.porch${sx > 0 ? 1 : 0}`, tag: 'building' });
    }
    // Geländer
    const rail = (a: V3, b: V3, step = 0.16, w = 0.05) => {
      acc.beam(lm.wood, [a[0], yb1 + 1.0, a[2]], [b[0], yb1 + 1.0, b[2]], 0.12, 0.08, tc);
      acc.beam(lm.wood, [a[0], yb1 + 0.12, a[2]], [b[0], yb1 + 0.12, b[2]], 0.1, 0.08, tc);
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const n = Math.max(2, Math.round(len / step));
      for (let k = 1; k < n; k++) {
        const t = k / n;
        acc.boxY(lm.wood, a[0] + (b[0] - a[0]) * t, yb1 + 0.12, yb1 + 1.0, a[2] + (b[2] - a[2]) * t, w, w, { color: shade(fc.timber, 1.25) });
      }
    };
    acc.lvl('detail', () => {
      rail([x0 + 0.06, 0, z1 - 0.06], [x1 - 0.06, 0, z1 - 0.06]);
      rail([x0 + 0.06, 0, z0 + jz], [x0 + 0.06, 0, z1 - 0.06]);
      rail([x1 - 0.06, 0, z0 + jz], [x1 - 0.06, 0, z1 - 0.06]);
    });
    // mittlere Entfernung: Vorderseite mit wenigen, dickeren Stäben
    acc.lvl('mid', () => rail([x0 + 0.06, 0, z1 - 0.06], [x1 - 0.06, 0, z1 - 0.06], 0.48, 0.08));
    for (const sx of [-1, 1]) postNF(acc, lm.wood, dx + sx * (bw / 2 - 0.06), yb1, yb1 + 1.08, z1 - 0.06, 0.13, fc.timber);
    // Blumenkästen am Geländer
    acc.in(P(0, 0, z1 - 0.02), () => {
      flowerBox(fc, dx - 1.2, yb1 + 1.12, 1.6);
      flowerBox(fc, dx + 1.2, yb1 + 1.12, 1.6);
    });
  } else {
    // kleines Vordach über der Tür
    const y = s.F + spec.door.h + 0.42;
    acc.in(P(dx, 0, D / 2), () => {
      buildRoof(acc, roofMat(s.ctx, def.roofColor), { kind: 'lean', W: spec.door.w + 1.0, D: 1.1, y0: y + 0.3, pitch: 0.5, ovE: 0.1, ovG: 0.05, t: 0.08, s: 1.6 }, { near: roofNearOf(s, def.roofColor, 0, 21) });
      for (const sx of [-1, 1]) {
        acc.beam(lm.wood, [sx * (spec.door.w / 2 + 0.35), y - 0.55, 0], [sx * (spec.door.w / 2 + 0.35), y - 0.02, 0.95], 0.1, 0.1, tc, [1, 0, 0]);
        acc.boxAt(lm.wood, sx * (spec.door.w / 2 + 0.35), y - 0.05, 0.5, 0.1, 0.1, 1.05, tc);
      }
    });
  }
}

// ───────────────────────── Schmiede-Esse ─────────────────────────

function forgeAnnex(s: BState, a: NonNullable<BuildingDef['annexes']>[number], idx: number, res: HouseResult): void {
  const { acc, lm, def, fc } = s;
  const W = def.size[0];
  const [ax, az] = a.pos;
  let rot = 0, Wa = a.size[0], Da = a.size[1];
  if (Math.abs(ax) - a.size[0] / 2 >= W / 2 - 0.05) { rot = ax > 0 ? Math.PI / 2 : -Math.PI / 2; Wa = a.size[1]; Da = a.size[0]; }
  else if (az < 0) rot = Math.PI;
  const F = s.F;
  const ha = a.height;
  const pitch = 0.34;
  const rise = Da * Math.tan(pitch);
  const tc: PO = { color: fc.timber };
  let chimTop = 0;
  let coal = new THREE.Vector3();
  acc.in(P(ax, 0, az, rot), () => {
    // Boden + Sockel
    acc.boxY(lm.stone, 0, s.G - 0.5, F, 0, Wa + 0.1, Da + 0.1, { color: '#9a9284', s: 2.2, skip: SKIP_NY });
    acc.boxY(lm.plain, 0, F, F + 0.02, 0, Wa - 0.1, Da - 0.1, { color: '#4a4038' });
    // Pfosten + Rähm (vorne offen)
    for (const x of [-Wa / 2 + 0.15, 0, Wa / 2 - 0.15]) {
      stonePier(acc, lm.ashlar, x, F, F + 0.3, Da / 2 - 0.15, 0.36, 0.36, { color: '#b4aa9a', s: 1.2 });
      postNF(acc, lm.wood, x, F + 0.3, F + ha, Da / 2 - 0.15, 0.24, fc.timber);
      beamNF(acc, lm.wood, [x, F + ha - 0.75, Da / 2 - 0.15], [x, F + ha - 0.05, Da / 2 - 0.85], 0.12, 0.12, fc.timber, [1, 0, 0]);
      for (const sx of [-1, 1]) if (Math.abs(x + sx * 0.7) < Wa / 2) beamNF(acc, lm.wood, [x, F + ha - 0.8, Da / 2 - 0.15], [x + sx * 0.6, F + ha - 0.18, Da / 2 - 0.15], 0.11, 0.12, fc.timber, [0, 0, 1]);
    }
    beamNF(acc, lm.wood, [-Wa / 2 - 0.05, F + ha - 0.1, Da / 2 - 0.15], [Wa / 2 + 0.05, F + ha - 0.1, Da / 2 - 0.15], 0.24, 0.22, fc.timber);
    // Seitenwand (halbhoch, Stein) an einer Seite
    stonePier(acc, lm.stone, -Wa / 2 + 0.2, F, F + 1.12, 0, 0.4, Da - 0.3, { color: '#c4baa8', s: 2 });
    stonePier(acc, lm.ashlar, -Wa / 2 + 0.2, F + 1.12, F + 1.24, 0, 0.5, Da - 0.22, { color: '#bdb3a2', s: 1.4, bottom: true });
    postNF(acc, lm.wood, -Wa / 2 + 0.2, F + 1.24, F + ha + rise * 0.5, -Da / 2 + 0.2, 0.2, fc.timber);
    // Pultdach
    buildRoof(acc, roofMat(s.ctx, def.roofColor), { kind: 'lean', W: Wa, D: Da, y0: F + ha + rise, pitch, ovE: 0.45, ovG: 0.3, t: 0.12, s: 1.9 }, { near: roofNearOf(s, def.roofColor, 0, 22) });
    // Esse
    const hx = 0.6, hz = -Da / 2 + 0.75;
    stonePier(acc, lm.stone, hx, F, F + 0.85, hz, 1.7, 1.2, { color: '#a39a8c', s: 1.6 });
    stonePier(acc, lm.ashlar, hx, F + 0.85, F + 0.95, hz, 1.8, 1.3, { color: '#8a8378', s: 1, bottom: true });
    acc.boxY(s.ctx.mats.glow('#ff6a1e', 2.4), hx, F + 0.95, F + 1.02, hz + 0.05, 1.0, 0.7, { cast: false });
    const rr = s.rnd;
    for (let k = 0; k < 14; k++) {
      acc.geo(lm.plain, icoGeo(0.06 + rr() * 0.05), P(hx + (rr() - 0.5) * 1.1, F + 1.02, hz + 0.05 + (rr() - 0.5) * 0.7, rr() * 6, rr()), { color: '#1a1614' });
    }
    // Rückwand der Esse + Haube + Schornstein
    acc.boxY(lm.stone, hx, F + 0.95, F + 1.8, hz - 0.5, 1.7, 0.2, { color: '#6a625a', s: 1.4 });
    acc.geo(lm.stone, cylGeo(0.42, 1.05, 0.9, 4), PS(hx, F + 2.25, hz - 0.05, 1, 1, 0.75, Math.PI / 4), { color: '#8a8278', s: 1.6 });
    const roofAt = F + ha + rise - (hz + 0.1 + Da / 2) * Math.tan(pitch);
    chimTop = chimney(acc, lm, hx, hz - 0.05, F + 2.6, Math.max(roofAt + 1.4, res.y0 + 0.6), 0.6, '#9a9286');
    coal = new THREE.Vector3(hx, F + 1.05, hz);
    acc.lvl('detail', () => forgeTools(s, lm, hx, hz, F, Wa, Da, tc));
  });
  // Weltposition der Glut: Annex-Rahmen → Gebäude → Welt
  const fr = P(ax, 0, az, rot);
  const lp = coal.clone().applyMatrix4(fr);
  const wp = s.toWorld(lp.x, lp.y, lp.z);
  s.ctx.lights.push({ pos: wp.clone().add(new THREE.Vector3(0, 0.35, 0)), color: 0xff7a30, intensity: 2.4, distance: 9, kind: 'forge', flicker: true });
  const cp = new THREE.Vector3(0.6, chimTop + 0.1, -Da / 2 + 0.7).applyMatrix4(fr);
  s.ctx.smoke.push({ pos: s.toWorld(cp.x, cp.y, cp.z), scale: 1.3 });
  const c = s.toWorld(ax, 0, az);
  s.ctx.colliders.push({ kind: 'box', x: c.x, z: c.z, hw: a.size[0] / 2, hd: a.size[1] / 2, rot: def.rot, y0: s.G, y1: F + ha + rise + 0.4, id: `${def.id}.annex${idx}`, tag: 'building' });
}

/** Blasebalg, Löschbottich, Werkzeugleiste, Kohlehaufen der Esse (Detailstufe) */
function forgeTools(s: BState, lm: BState['lm'], hx: number, hz: number, F: number, Wa: number, Da: number, tc: PO): void {
  const { acc } = s;
  {
    // Blasebalg
    const bx = hx - 1.25;
    acc.boxY(lm.wood, bx, F, F + 0.55, hz + 0.1, 0.5, 0.9, { color: '#5a4430' });
    acc.boxAt(lm.wood, bx, F + 0.62, hz + 0.1, 0.55, 0.05, 1.0, { color: '#6a5038' }, 0, -0.12);
    acc.boxAt(lm.plain, bx, F + 0.72, hz + 0.12, 0.5, 0.18, 0.86, { color: '#3a2a1e' }, 0, -0.06);
    acc.boxAt(lm.wood, bx, F + 0.84, hz + 0.1, 0.55, 0.05, 1.0, { color: '#6a5038' });
    acc.cylBetween(lm.metal, [bx + 0.2, F + 0.72, hz - 0.3], [hx - 0.6, F + 0.92, hz - 0.1], 0.04, 6, { color: '#3a3836' });
    acc.beam(lm.wood, [bx, F + 0.86, hz + 0.5], [bx, F + 1.35, hz + 1.1], 0.06, 0.06, { color: '#4a3424' });
    // Löschbottich
    acc.geo(lm.wood, cylGeo(0.36, 0.32, 0.55, 12, true), P(Wa / 2 - 0.8, F + 0.28, 0.5), { color: '#6a5038' });
    acc.geo(lm.plain, cylGeo(0.34, 0.34, 0.02, 12), P(Wa / 2 - 0.8, F + 0.48, 0.5), { color: '#2a3438' });
    for (const yy of [0.12, 0.44]) acc.geo(lm.metal, cylGeo(0.37, 0.37, 0.04, 12, true), P(Wa / 2 - 0.8, F + yy, 0.5), { color: '#2e2e30' });
    // Werkzeugleiste an der Hauswand
    acc.boxAt(lm.wood, Wa / 2 - 1.2, F + 1.75, -Da / 2 + 0.06, 1.4, 0.08, 0.08, tc);
    for (let k = 0; k < 5; k++) {
      const x = Wa / 2 - 1.75 + k * 0.28;
      acc.boxAt(lm.metal, x, F + 1.45, -Da / 2 + 0.1, 0.03, 0.55, 0.03, { color: '#2a2a2c' }, 0, 0, (k % 2 ? 1 : -1) * 0.08);
      acc.boxAt(lm.metal, x, F + 1.2, -Da / 2 + 0.1, k % 2 ? 0.14 : 0.06, 0.08, 0.06, { color: '#3a3a3c' });
    }
    // Kohlehaufen
    acc.geo(lm.plain, cylGeo(0.02, 0.55, 0.45, 9), P(-Wa / 2 + 0.85, F + 0.22, -Da / 2 + 0.7), { color: '#1e1c1a' });
  }
}

// ───────────────────────── Wasserrad ─────────────────────────

function waterWheel(s: BState): void {
  const { acc, lm, def } = s;
  const D = def.size[1];
  const R = 2.3, width = 1.0;
  const cx = 0.6, cz = -D / 2 - 0.95;
  const cy = s.waterLevel + R - 0.55;
  // Pfeiler im Fluss + Achse + Lager
  const pz = cz - width / 2 - 0.55;
  const gp = s.ground(cx, pz);
  acc.boxY(lm.stone, cx, gp - 0.4, cy - 0.2, pz, 0.9, 0.8, { color: '#8e877c', s: 1.8 });
  acc.boxY(lm.wood, cx, cy - 0.2, cy + 0.05, pz, 0.6, 0.45, { color: '#4a3a2a' });
  acc.cylBetween(lm.wood, [cx, cy, -D / 2 + 0.05], [cx, cy, pz - 0.1], 0.13, 8, { color: '#3e3226' });
  acc.boxY(lm.wood, cx, cy - 0.25, cy + 0.25, -D / 2 - 0.12, 0.5, 0.24, { color: '#4a3a2a' });

  // bewegliches Rad
  const dyn = new Acc(null);
  const wood: PO = { color: '#6a5844', uv: 'beam', s: 1 };
  const dark: PO = { color: '#4a3c2e', uv: 'beam', s: 1 };
  const n = 16;
  for (const zz of [-width / 2 + 0.06, width / 2 - 0.06]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const seg = (2 * Math.PI * (R - 0.1)) / n + 0.04;
      dyn.boxAt(lm.wood, Math.cos(a + Math.PI / n) * (R - 0.1), Math.sin(a + Math.PI / n) * (R - 0.1), zz, 0.16, seg, 0.1, wood, 0, 0, a + Math.PI / n);
      dyn.boxAt(lm.wood, Math.cos(a + Math.PI / n) * (R - 0.75), Math.sin(a + Math.PI / n) * (R - 0.75), zz, 0.1, (2 * Math.PI * (R - 0.75)) / n + 0.03, 0.08, wood, 0, 0, a + Math.PI / n);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      dyn.boxAt(lm.wood, Math.cos(a) * (R / 2), Math.sin(a) * (R / 2), zz, R - 0.2, 0.12, 0.1, wood, 0, 0, a);
    }
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    dyn.boxAt(lm.wood, Math.cos(a) * (R - 0.32), Math.sin(a) * (R - 0.32), 0, 0.62, 0.05, width + 0.04, dark, 0, 0, a);
  }
  dyn.geo(lm.wood, cylGeo(0.32, 0.32, width + 0.25, 10), P(0, 0, 0, 0, Math.PI / 2), { color: '#4a3c2e' });
  const wheel = dyn.toGroup('water-wheel');
  const holder = new THREE.Group();
  holder.name = `wheel:${def.id}`;
  holder.userData.dynamic = true; // Rad dreht sich (Updater)
  holder.position.copy(s.toWorld(cx, cy, cz));
  holder.rotation.y = def.rot;
  holder.add(wheel);
  s.ctx.root.add(holder);
  s.ctx.updaters.push((dt) => {
    wheel.rotation.z += dt * 0.55;
  });
  const c = s.toWorld(cx, 0, (cz + pz) / 2);
  s.ctx.colliders.push({ kind: 'box', x: c.x, z: c.z, hw: R + 0.2, hd: (width + 1.4) / 2, rot: def.rot, y0: s.waterLevel - 1, y1: cy + R, id: `${def.id}.wheel`, tag: 'building' });
}

// ───────────────────────── Taubenschlag ─────────────────────────

function dovecote(s: BState): void {
  const { acc, lm, def, fc } = s;
  const lx = -def.size[0] / 2 - 2.4, lz = 2;
  const g = s.ground(lx, lz);
  const top = g + 3.1;
  acc.boxY(lm.stone, lx, g - 0.3, g + 0.25, lz, 0.45, 0.45, { color: PLINTH });
  acc.boxY(lm.wood, lx, g + 0.25, top, lz, 0.18, 0.18, { color: fc.timber });
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    acc.beam(lm.wood, [lx + dx * 0.05, top - 0.75, lz + dz * 0.05], [lx + dx * 0.5, top - 0.02, lz + dz * 0.5], 0.08, 0.08, { color: fc.timber });
  }
  acc.boxY(lm.planks, lx, top, top + 0.06, lz, 1.3, 1.3, { color: '#8a6a48', uv: 'face', s: 0.8 });
  acc.boxY(lm.plaster, lx, top + 0.06, top + 0.95, lz, 1.05, 1.05, { color: '#f0e8d8', s: 1 });
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    acc.in(P(lx, 0, lz, a), () => {
      for (const x of [-0.25, 0.25]) {
        acc.boxAt(lm.dark, x, top + 0.48, 0.53, 0.16, 0.2, 0.02, {});
        acc.boxAt(lm.wood, x, top + 0.34, 0.6, 0.24, 0.03, 0.16, { color: '#6a4a30' });
      }
      acc.boxAt(lm.wood, 0, top + 0.08, 0.53, 1.05, 0.06, 0.04, { color: fc.timber });
    });
  }
  acc.in(P(lx, 0, lz), () => buildRoof(acc, s.ctx.mats.roof('red'), { kind: 'pyramid', W: 1.05, D: 1.05, y0: top + 0.95, pitch: 0.85, ovE: 0.22, ovG: 0.22, t: 0.08, s: 1.2 }, { ridge: 'tile', near: roofNearOf(s, 'red', 0, 23) }));
  // Tauben
  for (const [dx, dy, dz, r] of [[0.32, 0.36, 0.7, 0.3], [-0.6, 0.36, 0.25, 1.8], [0.15, 1.42, 0.15, 2.4]] as [number, number, number, number][]) {
    acc.geo(lm.plain, sphereGeo(0.08, 7, 5), PS(lx + dx, top + dy + 0.06, lz + dz, 1, 0.9, 1.6, r), { color: '#e8e8e4' });
    acc.geo(lm.plain, sphereGeo(0.045, 6, 4), P(lx + dx + Math.sin(r) * 0.11, top + dy + 0.15, lz + dz + Math.cos(r) * 0.11), { color: '#d8d8d4' });
  }
  const c = s.toWorld(lx, 0, lz);
  s.ctx.colliders.push({ kind: 'box', x: c.x, z: c.z, hw: 0.3, hd: 0.3, rot: def.rot, y0: g, y1: top + 1.8, id: `${def.id}.dovecote`, tag: 'prop' });
}

// ───────────────────────── Dachreiter (Rathaus) ─────────────────────────

function roofTurret(s: BState, res: HouseResult): void {
  const { acc, lm, fc } = s;
  const yR = res.roof ? res.roof.under(0, 0) : res.y0 + 3;
  const w = 2.0;
  const y1 = yR + 2.1;
  acc.boxY(lm.plaster, 0, yR - 1.2, y1, 0, w, w, { color: '#efe6d2', s: 1.6 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) postNF(acc, lm.wood, sx * (w / 2 - 0.08), yR - 0.2, y1, sz * (w / 2 - 0.08), 0.22, fc.timber);
  acc.boxY(lm.wood, 0, y1 - 0.16, y1, 0, w + 0.06, w + 0.06, { color: fc.timber });
  acc.lvl('detail', () => {
    for (let k = 0; k < 4; k++) acc.in(P(0, 0, 0, (k * Math.PI) / 2), () => acc.in(P(0, 0, w / 2), () => {
      hewn(acc, lm.wood, -w / 2, y1 - 0.08, w / 2, y1 - 0.08, 0.2, { color: fc.timber, z: 0.09 });
      for (const sx of [-1, 1]) hewn(acc, lm.wood, sx * (w / 2 - 0.12), y1 - 0.75, sx * (w / 2 - 0.62), y1 - 0.18, 0.1, { color: fc.timber, z: 0.05, bend: sx * 0.05 });
    }));
  }, false);
  // Zifferblätter vorn und hinten
  for (const sz of [1, -1]) {
    acc.in(P(0, 0, sz * (w / 2), sz > 0 ? 0 : Math.PI), () => {
      const cy = yR + 1.05;
      acc.geo(lm.plain, cylGeo(0.62, 0.62, 0.05, 20), P(0, cy, 0.03, 0, Math.PI / 2), { color: '#2a2a3a' });
      acc.geo(lm.plain, cylGeo(0.52, 0.52, 0.06, 20), P(0, cy, 0.04, 0, Math.PI / 2), { color: '#efe6cc' });
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        acc.boxAt(lm.metal, Math.sin(a) * 0.43, cy + Math.cos(a) * 0.43, 0.08, 0.04, k % 3 === 0 ? 0.12 : 0.07, 0.02, { color: '#c8a040' }, 0, 0, -a);
      }
      acc.boxAt(lm.metal, 0.1, cy + 0.12, 0.09, 0.035, 0.3, 0.02, { color: '#1a1a1a' }, 0, 0, -0.7);
      acc.boxAt(lm.metal, -0.14, cy + 0.03, 0.095, 0.03, 0.38, 0.02, { color: '#1a1a1a' }, 0, 0, 1.5);
    });
  }
  // offene Laterne mit Glocke
  const yl0 = y1, yl1 = y1 + 1.35;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) postNF(acc, lm.wood, sx * (w / 2 - 0.12), yl0, yl1, sz * (w / 2 - 0.12), 0.18, fc.timber);
  acc.boxY(lm.wood, 0, yl1 - 0.14, yl1, 0, w, w, { color: fc.timber });
  bell(acc, lm, 0, yl1 - 0.2, 0, 0.32);
  acc.in(P(0, 0, 0), () => {
    const info = buildRoof(acc, s.ctx.mats.roof('slate'), { kind: 'pyramid', W: w, D: w, y0: yl1, pitch: 1.18, ovE: 0.22, ovG: 0.22, t: 0.08, s: 1.4 }, { ridge: 'tile', near: roofNearOf(s, 'slate', 0, 24) });
    finial(acc, lm, 0, info.yTop - 0.05, 0, false);
    s.topY = Math.max(s.topY, info.yTop + 1.2);
  });
}

function bell(acc: Acc, lm: BState['lm'], x: number, yTop: number, z: number, r: number): void {
  acc.lvl('detail', () => bellParts(acc, lm, x, yTop, z, r));
}

function bellParts(acc: Acc, lm: BState['lm'], x: number, yTop: number, z: number, r: number): void {
  const pts: THREE.Vector2[] = [];
  const prof: [number, number][] = [[0.0, 1.0], [0.42, 0.98], [0.5, 0.86], [0.55, 0.6], [0.66, 0.3], [0.9, 0.08], [1.0, 0.0], [0.86, 0.02], [0.6, 0.2], [0.45, 0.6], [0.0, 0.62]];
  for (const [px, py] of prof) pts.push(new THREE.Vector2(px * r, py * r * 1.25));
  acc.geo(lm.metal, new THREE.LatheGeometry(pts, 12), P(x, yTop - r * 1.25, z), { color: '#a8783a' });
  acc.boxY(lm.wood, x, yTop - 0.02, yTop + 0.14, z, 0.2, r * 3, { color: '#4a3424' });
}

function finial(acc: Acc, lm: BState['lm'], x: number, y: number, z: number, sun: boolean): void {
  acc.lvl('detail', () => finialParts(acc, lm, x, y, z, sun));
}

function finialParts(acc: Acc, lm: BState['lm'], x: number, y: number, z: number, sun: boolean): void {
  const gold: PO = { color: '#d8a838' };
  acc.cylBetween(lm.metal, [x, y - 0.2, z], [x, y + 1.0, z], 0.03, 6, { color: '#2a2a2c' });
  acc.geo(lm.metal, sphereGeo(0.12, 10, 7), P(x, y + 0.3, z), gold);
  if (sun) {
    acc.geo(lm.metal, cylGeo(0.26, 0.26, 0.04, 16), P(x, y + 0.85, z, 0, Math.PI / 2), gold);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      acc.boxAt(lm.metal, x + Math.cos(a) * 0.38, y + 0.85 + Math.sin(a) * 0.38, z, k % 2 ? 0.2 : 0.3, 0.05, 0.03, gold, 0, 0, a);
    }
  } else {
    // Wetterfahne
    acc.boxAt(lm.metal, x + 0.18, y + 0.78, z, 0.5, 0.18, 0.02, { color: '#2a2a2c' });
    acc.boxAt(lm.metal, x - 0.12, y + 0.78, z, 0.16, 0.16, 0.02, { color: '#2a2a2c' }, 0, 0, Math.PI / 4);
  }
}

// ───────────────────────── Scheunentor ─────────────────────────

function barnFront(s: BState, spec: HouseSpec, res: HouseResult): void {
  const { acc, lm, def, fc } = s;
  const W = def.size[0], D = def.size[1];
  const F = s.F, h = spec.floors[0].h;
  const dw = spec.door.w, dh = spec.door.h, dx = def.door.offset;
  // Rampe statt Stufen vor dem Tor
  const gr = s.ground(dx, D / 2 + 1.4);
  if (F - gr > 0.05) wedge(acc, lm.stone, dw + 0.6, F - gr + 0.02, 1.4, P(dx, gr - 0.02, D / 2 + 0.7), { color: '#a8a090', s: 1.6 });
  acc.in(P(0, 0, D / 2), () => {
    for (const sx of [-1, 1]) acc.boxAt(lm.wood, sx * (W / 2 - 0.1), F + h / 2, 0.02, 0.22, h, 0.12, { color: fc.timber });
    acc.boxAt(lm.wood, 0, F + h - 0.1, 0.02, W, 0.2, 0.12, { color: fc.timber });
    acc.boxAt(lm.wood, 0, F + 0.1, 0.02, W, 0.2, 0.12, { color: fc.timber });
    // Torrahmen
    acc.boxAt(lm.wood, dx - dw / 2 - 0.12, F + dh / 2, 0.05, 0.24, dh, 0.16, { color: fc.timber });
    acc.boxAt(lm.wood, dx + dw / 2 + 0.12, F + dh / 2, 0.05, 0.24, dh, 0.16, { color: fc.timber });
    acc.boxAt(lm.wood, dx, F + dh + 0.12, 0.06, dw + 0.6, 0.24, 0.18, { color: fc.timber });
    // zwei Torflügel mit Z-Strebe
    const lc = '#6a4a30';
    for (const sx of [-1, 1]) {
      const cx = dx + sx * dw / 4;
      acc.boxAt(lm.planks, cx, F + dh / 2, 0.03, dw / 2 - 0.03, dh - 0.04, 0.06, { color: lc, uv: 'face', s: 1.2 });
      for (const yy of [0.18, 0.5, 0.82]) acc.boxAt(lm.wood, cx, F + dh * yy, 0.075, dw / 2 - 0.12, 0.14, 0.04, { color: shade(lc, 0.8) });
      acc.beam(lm.wood, [cx - sx * (dw / 4 - 0.12), F + dh * 0.2, 0.075], [cx + sx * (dw / 4 - 0.12), F + dh * 0.48, 0.075], 0.13, 0.04, { color: shade(lc, 0.8) }, [0, 0, 1]);
      acc.beam(lm.wood, [cx - sx * (dw / 4 - 0.12), F + dh * 0.52, 0.075], [cx + sx * (dw / 4 - 0.12), F + dh * 0.8, 0.075], 0.13, 0.04, { color: shade(lc, 0.8) }, [0, 0, 1]);
      for (const yy of [0.18, 0.82]) acc.boxAt(lm.metal, cx + sx * (dw / 4 - 0.35), F + dh * yy, 0.1, 0.7, 0.07, 0.015, { color: '#2a2a2c' });
    }
    acc.boxAt(lm.metal, dx, F + dh * 0.5, 0.1, 0.5, 0.08, 0.04, { color: '#2a2a2c' });
    // Lüftungsschlitze
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
      acc.boxAt(lm.dark, sx * (W / 2 - 1.2 - k * 0.5), F + h - 0.8, 0.005, 0.12, 0.7, 0.01, {});
    }
  });
  // Ladeluke im Giebel (rechte Seite)
  acc.in(sideFrame('right', W, D).m, () => {
    const yl = res.y0 + 0.3;
    acc.boxAt(lm.planks, 0, yl + 0.65, 0.03, 1.3, 1.3, 0.05, { color: '#6a4a30', uv: 'face', s: 1.2 });
    acc.boxAt(lm.wood, 0, yl + 1.38, 0.05, 1.6, 0.16, 0.1, { color: fc.timber });
    acc.boxAt(lm.wood, 0, yl - 0.05, 0.05, 1.6, 0.12, 0.1, { color: fc.timber });
    const ap = res.roof ? res.roof.under(W / 2, 0) : res.y0 + 4;
    acc.boxAt(lm.wood, 0, ap - 0.35, 0.6, 0.18, 0.18, 1.4, { color: fc.timber });
    acc.cylBetween(lm.plain, [0, ap - 0.42, 1.2], [0, yl + 1.6, 1.2], 0.015, 4, { color: '#8a7a5a' });
  });
}

// ───────────────────────── Kleinkram ─────────────────────────

function herbBundles(s: BState, res: HouseResult): void {
  s.acc.lvl('fine', () => herbBundleParts(s, res));
}

function herbBundleParts(s: BState, res: HouseResult): void {
  const { acc, lm, def, fc, rnd } = s;
  const D = def.size[1];
  const y = Math.min(res.roof ? res.roof.ye - 0.1 : s.F + 2.7, s.F + 2.75);
  const dx = def.door.offset;
  for (const side of [-1, 1]) {
    const xa = dx + side * 1.0, xb = dx + side * 2.8;
    acc.beam(lm.wood, [xa, y, D / 2 + 0.3], [xb, y, D / 2 + 0.3], 0.05, 0.05, { color: fc.timber });
    for (const xx of [xa, xb]) acc.boxAt(lm.wood, xx, y + 0.1, D / 2 + 0.15, 0.05, 0.25, 0.3, { color: fc.timber });
    for (let k = 0; k <= 4; k++) {
      const x = xa + ((xb - xa) * k) / 4;
      const len = 0.18 + rnd() * 0.12;
      acc.cylBetween(lm.plain, [x, y, D / 2 + 0.3], [x, y - 0.12, D / 2 + 0.3], 0.006, 3, { color: '#8a7a5a' });
      const col = [mix('#5a7a3a', '#8a9a4a', rnd()), '#9a6a8a', '#b89a4a'][k % 3];
      acc.geo(lm.plain, cylGeo(0.07, 0.015, len, 6), P(x, y - 0.12 - len / 2, D / 2 + 0.3, rnd() * 3), { color: col });
    }
  }
}

function awning(s: BState, res: HouseResult): void {
  const { acc, lm, def } = s;
  const D = def.size[1];
  const bays = res.bays.front.filter((b) => b.kind === 'window');
  if (!bays.length) return;
  const b = bays[0];
  const cx = (b.x0 + b.x1) / 2, w = b.x1 - b.x0 + 0.5;
  const y0 = s.F + 2.45, drop = 0.5, depth = 1.05;
  const tilt = Math.atan2(drop, depth);
  const len = Math.hypot(drop, depth);
  acc.in(P(cx, 0, D / 2), () => {
    const n = Math.round(w / 0.24);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * (w / n);
      acc.boxAt(lm.plain, x, y0 - drop / 2, depth / 2 + 0.04, w / n, 0.02, len, { color: i % 2 ? '#efe4cc' : '#a8392a' }, 0, tilt);
      acc.poly(lm.plain, [[x - w / n / 2, y0 - drop, depth + 0.05], [x + w / n / 2, y0 - drop, depth + 0.05], [x, y0 - drop - 0.16, depth + 0.05]], { color: i % 2 ? '#efe4cc' : '#a8392a' }, undefined, [0, 0, 1]);
    }
    for (const sx of [-1, 1]) acc.cylBetween(lm.metal, [sx * (w / 2 - 0.05), y0 - drop - 0.45, 0], [sx * (w / 2 - 0.05), y0 - drop, depth], 0.015, 4, { color: '#2a2a2c' });
    acc.boxAt(lm.wood, 0, y0 + 0.03, 0.06, w + 0.1, 0.08, 0.1, { color: '#4a3220' });
  });
}

function breadOven(s: BState): void {
  const { acc, lm, def } = s;
  const W = def.size[0];
  const lx = -W / 2 - 1.15, lz = 0.6;
  const g = Math.min(s.ground(lx, lz), s.F - 0.3);
  acc.boxY(lm.stone, lx, g - 0.3, s.F + 0.55, lz, 2.1, 2.3, { color: '#a49a8a', s: 2 });
  acc.geo(lm.stone, new THREE.SphereGeometry(1.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), PS(lx, s.F + 0.55, lz, 1, 0.82, 1), { color: '#b8967a', s: 1.5 });
  acc.boxY(lm.stone, lx + 0.25, s.F + 0.9, s.F + 2.2, lz + 0.55, 0.36, 0.36, { color: '#a08a76', s: 1.4 });
  acc.boxY(lm.ashlar, lx + 0.25, s.F + 2.2, s.F + 2.28, lz + 0.55, 0.46, 0.46, { color: '#8a847a' });
  s.ctx.smoke.push({ pos: s.toWorld(lx + 0.25, s.F + 2.4, lz + 0.55), scale: 0.7 });
  const c = s.toWorld(lx, 0, lz);
  s.ctx.colliders.push({ kind: 'box', x: c.x, z: c.z, hw: 1.05, hd: 1.15, rot: def.rot, y0: s.G, y1: s.F + 1.5, id: `${def.id}.oven`, tag: 'building' });
}

function hutDetails(s: BState): void {
  s.acc.lvl('detail', () => hutDetailParts(s));
}

function hutDetailParts(s: BState): void {
  const { acc, lm, def } = s;
  const W = def.size[0], D = def.size[1];
  // Netz am Giebel (Gitter aus dünnen Schnüren)
  acc.in(sideFrame('left', W, D).m, () => {
    const x0 = -1.4, x1 = 1.2, y0 = s.F + 0.6, y1 = s.F + 2.1;
    const col: PO = { color: '#5a5040' };
    for (let x = x0; x <= x1 + 1e-6; x += 0.16) acc.boxAt(lm.plain, x, (y0 + y1) / 2 - Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * 0.1, 0.06, 0.012, y1 - y0, 0.012, col);
    for (let y = y0; y <= y1 + 1e-6; y += 0.16) {
      const sag = (y1 - y) / (y1 - y0);
      acc.boxAt(lm.plain, (x0 + x1) / 2, y - sag * 0.08, 0.06, x1 - x0, 0.012, 0.012, col);
    }
    for (const x of [x0, x1]) acc.boxAt(lm.wood, x, y1 + 0.05, 0.08, 0.06, 0.06, 0.12, { color: '#4a3a2a' });
  });
  // Ruder an der Wand
  acc.in(sideFrame('front', W, D).m, () => {
    for (const [x, r] of [[-W / 2 + 0.55, 0.12], [-W / 2 + 0.85, 0.18]] as [number, number][]) {
      acc.beam(lm.wood, [x, s.F + 0.05, 0.25], [x + Math.sin(r) * 2.2, s.F + 2.1, 0.08], 0.05, 0.05, { color: '#8a6a48' });
      acc.boxAt(lm.wood, x + 0.02, s.F + 0.4, 0.25, 0.16, 0.6, 0.03, { color: '#8a6a48' }, 0, 0, -r);
    }
  });
}

// ───────────────────────── Nah- und Fernfassung freier Bauteile ─────────────────────────

/** Fernformen haben nur Eckpunkte – die eingebackene Verschattung würde dort ganze Flächen abdunkeln */
function untoned(acc: Acc, fn: () => void): void {
  const t = acc.tone;
  acc.tone = null;
  fn();
  acc.tone = t;
}

/** Werksteinkörper: aus der Ferne (und als Schatten) schlichter Quader, nah gefast und in Lagen */
function stonePier(acc: Acc, mat: THREE.Material, x: number, y0: number, y1: number, z: number, w: number, d: number, o: { color: string; s?: number; c?: number; course?: number; bottom?: boolean }): void {
  untoned(acc, () => acc.boxY(mat, x, y0, y1, z, w, d, { color: o.color, s: o.s ?? 1.6, detail: 'far' }));
  stoneBox(acc, mat, x, y0, y1, z, w, d, o);
}

/** Holzbalken a → b: Fernform Quader (Schatten), nah gefast und ungleich */
function beamNF(acc: Acc, mat: THREE.Material, a: V3, b: V3, w: number, h: number, color: string, up?: V3): void {
  untoned(acc, () => acc.beam(mat, a, b, w, h, { color, detail: 'far' }, up));
  hewnBeam(acc, mat, a, b, w, h, { color, up });
}

/** senkrechter Pfosten */
function postNF(acc: Acc, mat: THREE.Material, x: number, y0: number, y1: number, z: number, w: number, color: string): void {
  beamNF(acc, mat, [x, y0, z], [x, y1, z], w, w, color, [0, 0, 1]);
}

// ───────────────────────── Tempel ─────────────────────────

/** Tiefe der Fensterlaibungen im Quadermauerwerk */
const LANCET_DEPTH = 0.32;

/** Wandöffnung zu `lancet` */
function lancetOpening(cx: number, y0: number, w: number, hs: number): Opening {
  return { x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + hs, depth: LANCET_DEPTH, arch: { kind: 'lancet', rise: w * Math.sin(Math.PI / 3) } };
}

function lancet(f: FC, cx: number, y0: number, w: number, hs: number, color: string, glass = true): void {
  const { acc, lm } = f;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2, hs);
  shape.absarc(-w / 2, hs, w, 0, Math.PI / 3, false);
  shape.absarc(w / 2, hs, w, (2 * Math.PI) / 3, Math.PI, false);
  shape.lineTo(-w / 2, 0);
  const g = new THREE.ShapeGeometry(shape, 6);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + w / 2) / 0.9, uv.getY(i) / 0.9);
  const gm = glass ? f.glass : lm.dark;
  acc.geo(gm, g, P(cx, y0, 0.015), { uv: 'keep', detail: 'far' });
  acc.geo(gm, g, P(cx, y0, -LANCET_DEPTH + 0.02), { uv: 'keep', detail: 'detail', cast: false });
  g.dispose();
  lancetStones(f, cx, y0, w, hs, color);
}

/** Gewände aus Werksteinen, Überfangbogen, Sohlbank und Maßwerk in der Laibung */
function lancetStones(f: FC, cx: number, y0: number, w: number, hs: number, color: string): void {
  const { acc, lm } = f;
  const tint = (k: number) => shade(color, 0.96 + ((k * 37) % 11) * 0.012);
  // Gewändesteine, abwechselnd breit und schmal
  const n = Math.max(3, Math.round(hs / 0.34));
  for (let i = 0; i < n; i++) {
    const h = hs / n, bw = i % 2 ? 0.2 : 0.32;
    for (const sx of [-1, 1]) ashlarBlock(acc, lm.ashlar, cx + sx * (w / 2 + bw / 2 - 0.02), y0 + (i + 0.5) * h, bw, h - 0.012, 0.035, tint(i + (sx > 0 ? 5 : 0)), { c: 0.014 });
  }
  // Keilsteine beider Bogenhälften + vorspringender Überfangbogen
  const m = 4;
  for (const sx of [-1, 1]) for (let i = 0; i < m; i++) {
    const th = ((i + 0.5) / m) * (Math.PI / 3);
    const px = sx * (-w / 2 + Math.cos(th) * (w + 0.12)), py = hs + Math.sin(th) * (w + 0.12);
    ashlarBlock(acc, lm.ashlar, cx + px, y0 + py, 0.26, ((Math.PI / 3) * (w + 0.12)) / m - 0.01, 0.04, tint(i + 3), { rz: sx > 0 ? th : -th, c: 0.014 });
    const qx = sx * (-w / 2 + Math.cos(th) * (w + 0.29)), qy = hs + Math.sin(th) * (w + 0.29);
    ashlarBlock(acc, lm.ashlar, cx + qx, y0 + qy, 0.09, ((Math.PI / 3) * (w + 0.29)) / m + 0.02, 0.1, shade(color, 0.9), { rz: sx > 0 ? th : -th, c: 0.025 });
  }
  ashlarBlock(acc, lm.ashlar, cx, y0 - 0.07, w + 0.44, 0.14, 0.11, shade(color, 1.03), { c: 0.03 });
  // Maßwerk: Mittelpfosten, zwei Spitzbögen, Kreis
  const z = -LANCET_DEPTH + 0.13, so = { color: shade(color, 0.95), z, z0: z - 0.1, c: 0.02, rough: 0 };
  const b = 0.065;
  const ys = y0 + hs * 0.86;
  hewn(acc, lm.ashlar, cx, y0, cx, ys, b, so);
  for (const sx of [-1, 1]) {
    const x0 = cx, x1 = cx + (sx * w) / 2, xm = (x0 + x1) / 2, yt = ys + w * 0.36;
    hewn(acc, lm.ashlar, x0, ys, xm, yt, b * 0.85, { ...so, bend: sx * w * 0.06 });
    hewn(acc, lm.ashlar, x1, ys, xm, yt, b * 0.85, { ...so, bend: -sx * w * 0.06 });
  }
  if (w > 0.7) acc.geo(lm.ashlar, new THREE.TorusGeometry(w * 0.17, 0.035, 5, 12), P(cx, y0 + hs + w * 0.44, z - 0.04), { color: so.color, s: 1, detail: 'detail', cast: false });
}

/** Rundfenster mit Strahlenmaßwerk; Wandöffnung dazu: `roundOpening(cx, cy, r, LANCET_DEPTH)` */
function oculus(f: FC, cx: number, cy: number, r: number, color: string): void {
  const { acc, lm } = f;
  acc.geo(f.glass, circleGeo(r), P(cx, cy, 0.015), { uv: 'keep', detail: 'far' });
  acc.geo(f.glass, circleGeo(r), P(cx, cy, -LANCET_DEPTH + 0.02), { uv: 'keep', detail: 'detail', cast: false });
  const n = 14;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    ashlarBlock(acc, lm.ashlar, cx + Math.cos(a) * (r + 0.13), cy + Math.sin(a) * (r + 0.13), 0.28, (2 * Math.PI * (r + 0.13)) / n - 0.012, 0.05, shade(color, k % 2 ? 1.03 : 0.95), { rz: a, c: 0.018 });
    ashlarBlock(acc, lm.ashlar, cx + Math.cos(a) * (r + 0.32), cy + Math.sin(a) * (r + 0.32), 0.1, (2 * Math.PI * (r + 0.32)) / n + 0.02, 0.11, shade(color, 0.9), { rz: a, c: 0.028 });
  }
  const z = -LANCET_DEPTH + 0.14, col = shade(color, 0.95);
  const so = { color: col, z, z0: z - 0.1, c: 0.018, rough: 0 };
  const ring = (R: number, x: number, y: number, t: number, seg: number) => acc.geo(lm.ashlar, new THREE.TorusGeometry(R, t, 5, seg), P(x, y, z - 0.04), { color: col, s: 1, detail: 'detail', cast: false });
  ring(r * 0.22, cx, cy, 0.04, 14);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, a2 = a + Math.PI / 8;
    hewn(acc, lm.ashlar, cx + Math.cos(a) * r * 0.22, cy + Math.sin(a) * r * 0.22, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.055, so);
    ring(r * 0.2, cx + Math.cos(a2) * r * 0.76, cy + Math.sin(a2) * r * 0.76, 0.028, 10);
  }
}

/** Kragstein: zwei gefaste Stufen unter einem Gesims (Fassadenrahmen, Oberkante y) */
function corbel(acc: Acc, mat: THREE.Material, x: number, y: number, color: string): void {
  ashlarBlock(acc, mat, x, y - 0.08, 0.24, 0.16, 0.2, color, { c: 0.035 });
  ashlarBlock(acc, mat, x, y - 0.22, 0.2, 0.13, 0.11, shade(color, 0.94), { c: 0.035 });
}

/** Reihe von Kragsteinen zwischen x0 und x1 */
function corbels(s: BState, x0: number, x1: number, y: number, color: string): void {
  const n = Math.max(1, Math.round((x1 - x0) / 0.66));
  for (let i = 0; i <= n; i++) corbel(s.acc, s.lm.ashlar, x0 + ((x1 - x0) * i) / n, y, color);
}

/** Stufenportal unter einem Ziergiebel: drei Bogenläufe auf Säulchen, Tympanon mit Sonne (Fassadenrahmen, Türmitte x = 0) */
function templePortal(s: BState, ash: string, ashD: string): void {
  const { acc, lm, F } = s;
  const dw = 1.5, dh = 2.9;
  // Fernform
  acc.lvl('mid', () => {
    for (const sx of [-1, 1]) acc.boxY(lm.ashlar, sx * (dw / 2 + 0.5), F, F + dh, 0.14, 0.9, 0.3, { color: ash });
    for (let i = 0; i < 9; i++) {
      const a = Math.PI - ((i + 0.5) / 9) * Math.PI, r = dw / 2 + 0.45;
      acc.boxAt(lm.ashlar, Math.cos(a) * r, F + dh + Math.sin(a) * r, 0.14, 0.8, (Math.PI * r) / 9 + 0.05, 0.3, { color: shade(ash, i % 2 ? 1 : 0.93), s: 1.2 }, 0, 0, a);
    }
  }, false);
  // Bogenläufe
  for (let i = 0; i < 3; i++) {
    const r = dw / 2 + 0.13 + 0.24 * i, z1 = 0.09 + 0.11 * i;
    const c = shade(ash, 1 - 0.04 * i);
    const n = 11 + 2 * i;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI;
      ashlarBlock(acc, lm.ashlar, Math.cos(a) * r, F + dh + Math.sin(a) * r, 0.25, (Math.PI * r) / n - 0.004, z1, shade(c, k % 2 ? 1.04 : 0.95), { rz: a, c: 0.04 });
    }
    for (const sx of [-1, 1]) {
      const x = sx * r;
      ashlarBlock(acc, lm.ashlar, x, F + dh / 2, 0.25, dh, z1 - 0.07, c, { c: 0.02 });
      acc.geo(lm.ashlar, cylGeo(0.075, 0.075, dh - 0.5, 10, true), P(x, F + dh / 2, z1 + 0.01), { color: shade(ash, 1.06), s: 1, detail: 'detail', cast: false });
      stoneBox(acc, lm.ashlar, x, F, F + 0.25, z1, 0.23, 0.2, { color: ashD, s: 1, course: 1, c: 0.04 });
      acc.geo(lm.ashlar, cylGeo(0.125, 0.08, 0.16, 10, true), P(x, F + dh - 0.2, z1 + 0.01), { color: ash, s: 1, detail: 'detail', cast: false });
      stoneBox(acc, lm.ashlar, x, F + dh - 0.13, F + dh, z1, 0.25, 0.25, { color: ashD, s: 1, course: 1, bottom: true });
    }
  }
  // Ziergiebel
  const hw = 1.85, zg = 0.31, r = dw / 2 + 0.72, g0 = F + 3.15, g1 = F + 5.45;
  acc.in(P(0, 0, zg), () => {
    wallPanel(acc, lm.ashlar, {
      x0: -hw, x1: hw, y0: F, y1: g1, top: (x) => g1 - ((g1 - g0) * Math.abs(x)) / hw, breaks: [0], color: ash, s: 2, seed: 5, wave: 0.02,
      openings: [{ x0: -r, x1: r, y0: F, y1: F + dh, depth: 0.05, arch: { kind: 'round', rise: r } }],
    });
    for (const sx of [-1, 1]) {
      hewn(acc, lm.ashlar, sx * (hw + 0.1), g0 - 0.14, 0, g1 - 0.02, 0.2, { color: ashD, z: 0.1, z0: -zg, c: 0.04, rough: 0, caps: true });
      stoneBox(acc, lm.ashlar, sx * (hw - 0.14), F, g0 + 0.05, -0.12, 0.34, 0.42, { color: shade(ash, 0.95), s: 1.6 });
      stoneBox(acc, lm.ashlar, sx * (hw - 0.14), g0 + 0.05, g0 + 0.2, -0.12, 0.44, 0.52, { color: ashD, s: 1.2, bottom: true, c: 0.05 });
      acc.geo(lm.ashlar, cylGeo(0.012, 0.13, 0.55, 8), P(sx * (hw - 0.14), g0 + 0.47, -0.12), { color: ash, s: 1, detail: 'detail', cast: false });
    }
    acc.geo(lm.ashlar, sphereGeo(0.13, 10, 7), P(0, g1 + 0.16, 0), { color: ash, s: 1, detail: 'detail', cast: false });
  });
  // Tympanon mit Sonne
  acc.geo(lm.ashlar, new THREE.CircleGeometry(dw / 2 + 0.1, 16, 0, Math.PI), P(0, F + dh, 0.03), { color: shade(ash, 1.05), s: 1 });
  const gold: PO = { color: '#d8a838' };
  acc.geo(lm.metal, cylGeo(0.2, 0.2, 0.05, 16), P(0, F + dh + 0.22, 0.06, 0, Math.PI / 2), gold);
  for (let k = 0; k < 9; k++) {
    const a = (k / 8) * Math.PI;
    acc.boxAt(lm.metal, Math.cos(a) * 0.36, F + dh + 0.22 + Math.sin(a) * 0.36 * 0.9, 0.06, 0.2, 0.045, 0.03, gold, 0, 0, a);
  }
}

function buildTemple(def: BuildingDef, ctx: BuildContext, wl: number): void {
  const W = def.size[0], D = def.size[1];
  const s = createState(def, ctx, [[0, -D / 2 - 1.7, 7.2, 3.4]], 0.3, wl);
  const { acc, lm, fc } = s;
  const F = s.F, G = s.G;
  const ash = mix(def.wallColor, '#ffffff', 0.15);
  const ashD = shade(ash, 0.86);
  const H = 7.4, yW = F + H;
  const T = 4.4, tz = D / 2 - T / 2;
  const so: PO = { color: ash, s: 2 };
  const tp = Math.tan(0.8);
  const apex = yW + (W / 2) * tp;
  const yB0 = F + 13.4, yB1 = F + 17.0;
  const seed = hashString(def.id) % 997;
  // Verschattung: Schiff (First entlang Z) bzw. Turm mit eigenem Kranzgesims
  const t0 = houseTone({ W: D, D: W, G, F, y0: yW - 0.2, tp, hip: false, floorsY: [F], jz: 0, jx: 0 });
  const toneNave = (x: number, y: number, z: number): number => t0(z, y, x);
  const toneTower = (_x: number, y: number): number => (0.66 + 0.34 * sstep(G - 0.15, F + 0.9, y)) * (y < yB0 ? 0.68 + 0.32 * sstep(0, 0.9, yB0 - 0.2 - y) : 0.7 + 0.3 * sstep(-0.1, 0.8, yB1 - y));
  // Sockel mit Deckprofil
  acc.boxY(lm.ashlar, 0, G - 0.6, F, 0, W + 0.5, D + 0.3, { color: '#b4ac9e', s: 1.6, skip: SKIP_NY, grime: plinthGrime(s), detail: 'far' });
  acc.boxY(lm.ashlar, 0, F - 0.12, F + 0.02, 0, W + 0.62, D + 0.42, { color: '#c4bcae', s: 1.6, detail: 'far' });
  acc.tone = toneNave;
  stoneBox(acc, lm.ashlar, 0, G - 0.6, F - 0.1, 0, W + 0.5, D + 0.3, { color: '#c6beae', s: 1.6 });
  stoneBox(acc, lm.ashlar, 0, F - 0.14, F + 0.02, 0, W + 0.64, D + 0.44, { color: '#d2cabb', s: 1.6, c: 0.05, bottom: true });
  acc.tone = null;
  // Schiff (ohne Turmbereich) + Turm mit Türnische
  acc.grimeBoxY(lm.ashlar, 0, F, yW, -T / 2, W, D - T, { ...so, skip: SKIP_NY | SKIP_PY, detail: 'far' }, 1.0, GRIME_F);
  for (const sx of [-1, 1]) acc.grimeBoxY(lm.ashlar, sx * (T / 2 + (W - T) / 4), F, yW, tz, (W - T) / 2, T, { ...so, skip: SKIP_NY | SKIP_PY, detail: 'far' }, 1.0, GRIME_F);
  acc.in(P(0, 0, tz), () => notchedBody(s, lm.ashlar, { ...so, detail: 'far' }, T, T, F, yB0, -0.75, 0.75, 2.9, 1.8));
  acc.boxY(lm.ashlar, 0, yB0 - 0.2, yB0, tz, T - 0.1, T - 0.1, so);
  acc.tone = toneNave;
  const panel = (q: { x0: number; x1: number; y0: number; y1: number; openings?: Opening[]; top?: (x: number) => number; breaks?: number[]; map?: (x: number, y: number, z: number) => V3; nor?: (x: number) => V3 }, k: number) => wallPanel(acc, lm.ashlar, { ...q, color: ash, s: 2, seed: seed + k, wave: 0.025, streaks: true });
  // Gesims auf Kragsteinen
  stonePier(acc, lm.ashlar, 0, yW - 0.32, yW, -T / 2, W + 0.3, D - T + 0.3, { color: ashD, s: 1.6, c: 0.06, bottom: true });
  // Strebepfeiler + Lanzettfenster an den Längsseiten
  const bz = [-D / 2 + 0.45, -4.3, -0.15, 3.9];
  for (const sx of [-1, 1]) {
    for (const z of bz) {
      stonePier(acc, lm.ashlar, sx * (W / 2 + 0.45), G - 0.3, F + 0.5, z, 1.02, 1.02, { color: ashD, s: 1.6, c: 0.06 });
      stonePier(acc, lm.ashlar, sx * (W / 2 + 0.45), F + 0.5, F + 3.4, z, 0.9, 0.9, { color: ashD, s: 1.6 });
      wedge(acc, lm.ashlar, 1.0, 0.6, 1.0, P(sx * (W / 2 + 0.47), F + 3.4, z, sx > 0 ? -Math.PI / 2 : Math.PI / 2), { color: shade(ashD, 1.06), s: 1.4 });
      stonePier(acc, lm.ashlar, sx * (W / 2 + 0.28), F + 3.4, F + 5.9, z, 0.56, 0.74, { color: ashD, s: 1.6 });
      wedge(acc, lm.ashlar, 0.84, 0.64, 0.64, P(sx * (W / 2 + 0.3), F + 5.9, z, sx > 0 ? -Math.PI / 2 : Math.PI / 2), { color: shade(ashD, 1.06), s: 1.4 });
    }
    const side = sx > 0 ? 'right' : 'left';
    acc.in(sideFrame(side, W, D).m, () => {
      const wins: [number, number, number, number][] = [];
      for (let k = 0; k < bz.length - 1; k++) {
        const zc = (bz[k] + bz[k + 1]) / 2;
        wins.push([sx > 0 ? -zc : zc, F + 2.3, 1.05, 2.5]);
      }
      // Fenster neben dem Turm
      wins.push([sx > 0 ? -(D / 2 - 2.2) : D / 2 - 2.2, F + 3.0, 0.8, 1.6]);
      for (const [x, y, w, h] of wins) lancet(fc, x, y, w, h, ash);
      panel({ x0: -D / 2, x1: D / 2, y0: F, y1: yW, openings: wins.map(([x, y, w, h]) => lancetOpening(x, y, w, h)) }, 10 + sx);
      corbels(s, -D / 2 + (sx > 0 ? T : 0) + 0.35, D / 2 - (sx > 0 ? 0 : T) - 0.35, yW - 0.32, ashD);
    });
  }
  // Dach (First entlang Z)
  let roofTopY = 0;
  acc.tone = null;
  acc.in(P(0, 0, 0, Math.PI / 2), () => {
    const info = buildRoof(acc, roofMat(ctx, def.roofColor), { kind: 'gable', W: D, D: W, y0: yW, pitch: 0.8, ovE: 0.5, ovG: 0.3, t: 0.16, s: 1.9 }, { ridge: 'tile', near: roofNearOf(s, def.roofColor) });
    roofTopY = info.yTop;
  });
  acc.tone = toneNave;
  // Giebel vorn (seitlich des Turms sichtbar) und hinten mit Rosette
  const gableTop = (x: number): number => yW + (W / 2 - Math.abs(x)) * tp;
  for (const side of ['front', 'back'] as const) {
    acc.in(sideFrame(side, W, D).m, () => {
      prism(acc, lm.ashlar, [[-W / 2, yW], [W / 2, yW], [0, apex]], -0.4, 0, { ...so, detail: 'far' });
      if (side === 'back') {
        oculus(fc, 0, yW + 1.8, 0.85, ash);
        panel({ x0: -W / 2, x1: W / 2, y0: F, y1: apex, top: gableTop, breaks: [0], openings: [roundOpening(0, yW + 1.8, 0.85, LANCET_DEPTH)] }, 20);
      } else for (const sx of [-1, 1]) panel({ x0: sx > 0 ? T / 2 : -W / 2, x1: sx > 0 ? W / 2 : -T / 2, y0: F, y1: apex, top: gableTop }, 22 + sx);
      for (const sx of [-1, 1]) {
        // Eckquader und Ortgangleiste
        for (let k = 0, y = F; y < yW - 0.1; k++, y += 0.42) ashlarBlock(acc, lm.ashlar, sx * (W / 2 - (k % 2 ? 0.19 : 0.29) + 0.03), y + 0.21, k % 2 ? 0.38 : 0.58, 0.405, 0.05, shade(ash, 0.94 + ((k * 7) % 5) * 0.03), { c: 0.02 });
        hewn(acc, lm.ashlar, sx * (W / 2 + 0.04), yW - 0.12, sx * (side === 'front' ? T / 2 : 0), side === 'front' ? gableTop(T / 2) - 0.16 : apex - 0.16, 0.26, { color: ashD, z: 0.12, c: 0.05, rough: 0 });
      }
    });
  }
  // Turm: Wände, Lisenen, Gurtgesimse, Portal, Okulus, Glockenstube, Helm
  acc.tone = toneTower;
  acc.in(P(0, 0, tz), () => {
    for (const side of ['front', 'right', 'back', 'left'] as const) {
      acc.in(sideFrame(side, T, T).m, () => {
        const front = side === 'front';
        panel({
          x0: -T / 2, x1: T / 2, y0: front ? F : yW, y1: yB0,
          openings: front ? [{ x0: -0.75, x1: 0.75, y0: F, y1: F + 2.9, depth: 0.5, bare: true }, roundOpening(0, F + 6.8, 0.72, LANCET_DEPTH), lancetOpening(0, F + 10.0, 0.5, 1.2)] : [],
        }, 30 + side.length);
        corbels(s, -T / 2 + 0.55, T / 2 - 0.55, yB0 - 0.2, ashD);
      });
    }
  });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) stonePier(acc, lm.ashlar, sx * (T / 2 - 0.2), F, yB0, tz + sz * (T / 2 - 0.2), 0.5, 0.5, { color: ashD, s: 1.6 });
  for (const yy of [F + 4.4, F + 9.2, yB0]) stonePier(acc, lm.ashlar, 0, yy - 0.2, yy, tz, T + 0.18, T + 0.18, { color: ashD, s: 1.6, c: 0.05, bottom: true });
  acc.in(sideFrame('front', W, D).m, () => {
    templePortal(s, ash, ashD);
    oculus(fc, 0, F + 6.8, 0.72, ash);
    lancet(fc, 0, F + 10.0, 0.5, 1.2, ash, true);
  });
  animatedDoor(s, -0.75 + 0.02, F, D / 2 - 0.06, 1.46, 2.86);
  // Glockenstube: Eckpfeiler, Mittelsäulen, Rundbögen
  const pw = 1.0;
  const spring = yB1 - 1.0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) stonePier(acc, lm.ashlar, sx * (T / 2 - pw / 2), yB0, yB1, tz + sz * (T / 2 - pw / 2), pw, pw, { color: ash, s: 2 });
  const ow = (T - 2 * pw - 0.28) / 2;
  for (let k = 0; k < 4; k++) {
    acc.in(P(0, 0, tz, (k * Math.PI) / 2), () => {
      acc.in(P(0, 0, T / 2), () => {
        untoned(acc, () => acc.lvl('far', () => {
          acc.boxY(lm.ashlar, 0, yB0, spring, -0.2, 0.28, 0.4, { color: ash, s: 1 });
          acc.boxY(lm.ashlar, 0, spring, yB1, -0.22, T, 0.44, so);
          // Bogenzwickel
          for (const c of [-(0.14 + ow / 2), 0.14 + ow / 2]) {
            const r = ow / 2;
            const n = 6;
            for (let i = 0; i < n; i++) {
              const xa = c - r + (i * ow) / n, xb = xa + ow / n;
              const xm = (xa + xb) / 2 - c;
              const ya = spring - r + Math.sqrt(Math.max(0, r * r - xm * xm));
              acc.boxY(lm.ashlar, (xa + xb) / 2, ya, spring + 0.01, -0.22, ow / n + 0.005, 0.42, so);
            }
          }
        }));
        // nah: Wand mit zwei Rundbogenöffnungen (innen und außen), Kämpfer und Keilsteine
        const r = ow / 2, xw = T / 2 - pw;
        const ops = (bare: boolean): Opening[] => [-1, 1].map((sg) => ({ x0: sg * (0.14 + r) - r, x1: sg * (0.14 + r) + r, y0: yB0, y1: spring - r, depth: 0.44, arch: { kind: 'round', rise: r }, bare }));
        panel({ x0: -xw, x1: xw, y0: yB0, y1: yB1, openings: ops(false) }, 40 + k);
        acc.in(P(0, 0, -0.44, Math.PI), () => panel({ x0: -xw, x1: xw, y0: yB0, y1: yB1, openings: ops(true) }, 50 + k));
        ashlarBlock(acc, lm.ashlar, 0, spring - r - 0.07, 0.42, 0.16, 0.07, ashD, { c: 0.035 });
        for (const sg of [-1, 1]) {
          ashlarBlock(acc, lm.ashlar, sg * (xw - 0.02), spring - r - 0.07, 0.24, 0.16, 0.07, ashD, { c: 0.035 });
          for (let i = 0; i < 7; i++) {
            const a = ((i + 0.5) / 7) * Math.PI;
            ashlarBlock(acc, lm.ashlar, sg * (0.14 + r) + Math.cos(a) * (r + 0.1), spring - r + Math.sin(a) * (r + 0.1), 0.2, (Math.PI * (r + 0.1)) / 7 - 0.01, 0.045, shade(ash, i % 2 ? 1.04 : 0.95), { rz: a, c: 0.016 });
          }
        }
        stonePier(acc, lm.ashlar, 0, yB0 - 0.05, yB0 + 0.12, 0.0, T + 0.1, 0.16, { color: ashD });
      });
    });
  }
  bell(acc, lm, 0, spring + 0.1, tz, 0.5);
  stonePier(acc, lm.ashlar, 0, yB1, yB1 + 0.28, tz, T + 0.12, T + 0.12, { color: ashD, s: 1.6, c: 0.05, bottom: true });
  acc.tone = null;
  let spireTop = 0;
  acc.in(P(0, 0, tz), () => {
    const info = buildRoof(acc, roofMat(ctx, def.roofColor), { kind: 'pyramid', W: T, D: T, y0: yB1 + 0.28, pitch: 1.26, ovE: 0.22, ovG: 0.22, t: 0.12, s: 1.6 }, { ridge: 'tile', near: roofNearOf(s, def.roofColor, 0, 25) });
    finial(acc, lm, 0, info.yTop - 0.05, 0, true);
    spireTop = info.yTop + 1.3;
  });
  // Apsis
  const ar = 3.4, az = -D / 2, ah = 5.6;
  const apseAt = (th: number, rr: number, fn: () => void) => acc.in(P(Math.sin(th) * rr, 0, az + Math.cos(th) * rr, th), fn);
  acc.geo(lm.ashlar, cylGeo(ar + 0.25, ar + 0.25, F - G + 0.6, 20, false, Math.PI, Math.PI / 2), P(0, (G - 0.6 + F) / 2, az), { color: '#b4ac9e', s: 1.6 });
  acc.geo(lm.ashlar, cylGeo(ar + 0.32, ar + 0.32, 0.14, 20, false, Math.PI, Math.PI / 2), P(0, F - 0.05, az), { color: '#c4bcae', s: 1.6 });
  acc.geo(lm.ashlar, cylGeo(ar, ar, ah, 14, false, Math.PI, Math.PI / 2), P(0, F + ah / 2, az), { ...so, detail: 'far' });
  acc.geo(lm.ashlar, cylGeo(ar + 0.14, ar + 0.14, 0.28, 20, false, Math.PI, Math.PI / 2), P(0, F + ah - 0.14, az), { color: ashD, s: 1.6 });
  acc.tone = (_x, y) => (0.66 + 0.34 * sstep(G - 0.15, F + 0.9, y)) * (0.6 + 0.4 * sstep(0, 0.9, F + ah - 0.15 - y));
  const ths = [-0.8, 0, 0.8];
  for (const dt of ths) apseAt(Math.PI + dt, ar, () => lancet(fc, 0, F + 2.0, 0.6, 1.5, ash));
  panel({
    x0: (-Math.PI / 2) * ar, x1: (Math.PI / 2) * ar, y0: F, y1: F + ah, openings: ths.map((dt) => lancetOpening(dt * ar, F + 2.0, 0.6, 1.5)),
    map: (x, y, z) => { const th = Math.PI + x / ar; return [Math.sin(th) * (ar + z), y, az + Math.cos(th) * (ar + z)]; },
    nor: (x) => { const th = Math.PI + x / ar; return [Math.sin(th), 0, Math.cos(th)]; },
  }, 60);
  for (let k = 0; k < 15; k++) apseAt(Math.PI / 2 + ((k + 0.5) / 15) * Math.PI, ar, () => corbel(acc, lm.ashlar, 0, F + ah - 0.28, ashD));
  for (const dt of [-1.2, -0.4, 0.4, 1.2]) apseAt(Math.PI + dt, ar + 0.06, () => stonePier(acc, lm.ashlar, 0, F, F + ah - 0.28, 0, 0.42, 0.26, { color: ashD, s: 1.6 }));
  acc.tone = null;
  {
    const pitch = 0.7, tpa = Math.tan(pitch), ov = 0.4, t = 0.14;
    const Re = ar + ov, ye = F + ah - ov * tpa, yA = F + ah + ar * tpa, tv = t / Math.cos(pitch);
    const n = 10;
    const rmat = roofMat(ctx, def.roofColor);
    const far: PO = { detail: 'far' };
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI / 2 + (i / n) * Math.PI, a1 = Math.PI / 2 + ((i + 1) / n) * Math.PI, am = (a0 + a1) / 2;
      const p0: V3 = [Math.sin(a0) * Re, ye, az + Math.cos(a0) * Re], p1: V3 = [Math.sin(a1) * Re, ye, az + Math.cos(a1) * Re];
      const u0 = (a0 * Re) / 1.9, u1 = (a1 * Re) / 1.9, vv = Re / Math.cos(pitch) / 1.9;
      acc.poly(rmat, [[p0[0], ye + tv, p0[2]], [p1[0], ye + tv, p1[2]], [0, yA + tv, az]], far, [[u0, 0], [u1, 0], [(u0 + u1) / 2, vv]], [Math.sin(am), 1, Math.cos(am)]);
      acc.poly(rmat, [p0, p1, [0, ye, az]], { uv: 'world' }, undefined, [0, -1, 0]);
      acc.poly(rmat, [p0, p1, [p1[0], ye + tv, p1[2]], [p0[0], ye + tv, p0[2]]], { uv: 'world', ...far }, undefined, [Math.sin(am), 0, Math.cos(am)]);
    }
    acc.in(P(0, 0, az), () => coneTiles(acc, { ...roofNearOf(s, def.roofColor, 0, 26), s: 1.9 }, Re, ye + tv, yA + tv, Math.PI / 2, 1.5 * Math.PI));
  }
  // Freitreppe
  acc.in(P(0, 0, D / 2), () => steps(acc, lm.ashlar, 0, 0, 4.6, F, (x, z) => s.ground(x, z + D / 2), { color: '#cfc8ba', s: 1.4, rise: 0.15, run: 0.38 }));
  pushCollider(s, 0, 0, W + 1.8, D, Math.max(spireTop, roofTopY));
  pushCollider(s, 0, -D / 2 - ar / 2, ar * 2 + 0.4, ar, F + ah + ar * 0.85, `${def.id}.apse`);
}

// ───────────────────────── Wachturm ─────────────────────────

function buildWatchtower(def: BuildingDef, ctx: BuildContext, wl: number): void {
  const s = createState(def, ctx, [], 0.3, wl);
  const { acc, lm, fc } = s;
  const R = Math.min(def.size[0], def.size[1]) / 2;
  const F = s.F, G = s.G;
  const col = mix(def.wallColor, '#ffffff', 0.58);
  const so: PO = { color: col, s: 2.2 };
  const seg = 18;
  const yS = F + 8.2;
  // Fernform: geböschter Sockel und Schaft
  acc.geo(lm.stone, cylGeo(R + 0.1, R + 0.42, F + 1.3 - (G - 0.6), seg, true), P(0, (G - 0.6 + F + 1.3) / 2, 0), { color: shade(col, 0.92), s: 2.2, detail: 'far' });
  acc.geo(lm.stone, cylGeo(R, R, yS - (F + 1.3), seg, true), P(0, (F + 1.3 + yS) / 2, 0), { ...so, detail: 'far' });
  acc.geo(lm.ashlar, cylGeo(R + 0.16, R + 0.16, 0.18, 26, true), P(0, F + 1.35, 0), { color: '#c8c0b2', s: 1.4, detail: 'far' });
  const Rg = R + 0.42, ng = 12, gh = 2.3;
  const yg0 = yS + 0.16, yg1 = yg0 + gh;
  acc.tone = (_x, y) => (0.68 + 0.32 * sstep(G - 0.15, F + 0.9, y)) * (y < yS ? 0.55 + 0.45 * sstep(-0.1, 1.0, yS - 0.45 - y) : 0.55 + 0.45 * sstep(-0.1, 0.9, yg1 - y));
  // Fenster, Scharten, Tür
  const at = (th: number, fn: () => void, r = R) => acc.in(P(Math.sin(th) * r, 0, Math.cos(th) * r, th), fn);
  const sc = '#d0c8b8';
  const ops: Opening[] = [];
  const open = (th: number, y0: number, w: number, h: number, depth: number, arch?: Opening['arch']) => ops.push({ x0: th * R - w / 2, x1: th * R + w / 2, y0, y1: y0 + h, depth, arch });
  // Tür: sitzt vor der Böschung, das Blatt in der Laibung
  at(0, () => {
    acc.boxAt(lm.wood, 0, F + 1.05, 0.02, 1.0, 2.05, 0.06, { color: fc.doorColor, detail: 'mid' });
    acc.lvl('detail', () => {
      doorway(fc, 0, F, 1.0, 2.05, { stone: true, stoneColor: sc, arched: true, staticLeaf: true, recess: 0.24 });
      acc.boxAt(lm.dark, 0, F + 1.25, -0.4, 1.3, 2.7, 0.02, { cast: false });
    }, false);
  }, R + 0.2);
  open(0, F, 1.0, 2.05, 0.45, { kind: 'round', rise: 0.28 });
  const win = (th: number, y: number, w: number, h: number) => {
    at(th, () => windowAt(fc, 0, y, w, h, { stone: true, stoneColor: sc, shutters: false, recess: 0.24 }));
    open(th, y, w, h, 0.24);
  };
  win(0, F + 3.6, 0.55, 0.85);
  for (const th of [Math.PI / 2, -Math.PI / 2, Math.PI - 0.001]) win(th, F + 5.4, 0.5, 0.8);
  for (const th of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
    const y = F + 2.6 + (th > 0 ? 0 : 1.6);
    at(th, () => {
      acc.boxAt(lm.dark, 0, y + 0.45, 0.005, 0.12, 0.9, 0.02, { detail: 'mid' });
      acc.boxAt(lm.dark, 0, y + 0.45, -0.32, 0.3, 1.0, 0.02, { detail: 'detail', cast: false });
      ashlarBlock(acc, lm.ashlar, 0, y + 0.98, 0.46, 0.17, 0.045, sc);
      ashlarBlock(acc, lm.ashlar, 0, y - 0.07, 0.4, 0.14, 0.07, sc, { c: 0.03 });
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) ashlarBlock(acc, lm.ashlar, sx * (0.06 + (k % 2 ? 0.1 : 0.14)), y + 0.15 + k * 0.3, k % 2 ? 0.2 : 0.28, 0.285, 0.035, shade(sc, 0.95 + k * 0.03));
    });
    open(th, y, 0.12, 0.9, 0.3);
  }
  // Mauer rundum; das Fenster hinten liegt auf der Naht und wird deshalb am Rand gespiegelt geöffnet
  const rAt = (y: number): number => (y < F + 1.3 ? R + 0.1 + (0.32 * (F + 1.3 - y)) / (F + 1.3 - (G - 0.6)) : R);
  const seam = Math.PI / 8;
  const ring: Opening[] = ops.map((o) => (o.x0 > (Math.PI - 0.3) * R ? { ...o, x0: o.x0 - 2 * Math.PI * R, x1: o.x1 - 2 * Math.PI * R } : o));
  wallPanel(acc, lm.stone, {
    x0: (-Math.PI - seam) * R, x1: (Math.PI - seam) * R, y0: G - 0.6, y1: yS, yBreaks: [F + 1.3, F + 1.301], openings: ring, color: col, s: (2 * Math.PI * R) / Math.max(1, Math.round((2 * Math.PI * R) / 2.2)), step: 0.55, wave: 0.05, seed: 77, streaks: true,
    map: (x, y, z) => [Math.sin(x / R) * (rAt(y) + z), y, Math.cos(x / R) * (rAt(y) + z)], nor: (x) => [Math.sin(x / R), 0, Math.cos(x / R)],
  });
  // Efeu an der Flussseite
  ivy(acc, lm, {
    x: 1.25 * R, y0: G - 0.1, y1: F + 5.2, x0: 0.45 * R, x1: 2.3 * R, spread: 2.6, seed: 5, avoid: ring.map((o) => ({ x0: o.x0 - 0.3, x1: o.x1 + 0.3, y0: o.y0 - 0.15, y1: o.y1 + 0.25 })), z: () => 0.05,
    map: (x, y, z) => [Math.sin(x / R) * (rAt(y) + z), y, Math.cos(x / R) * (rAt(y) + z)],
  });
  // Gurt am Fuß des Schafts (an der Tür unterbrochen)
  for (let k = 0; k < 22; k++) {
    const th = 0.28 + ((k + 0.5) / 22) * (2 * Math.PI - 0.56);
    at(th, () => stoneBox(acc, lm.ashlar, 0, F + 1.24, F + 1.44, 0, (2 * Math.PI * (R + 0.2)) / 22 - 0.1, 0.42, { color: shade('#c8c0b2', 0.95 + (k % 3) * 0.04), s: 1.4, course: 1, c: 0.05, bottom: true }));
  }
  acc.in(P(0, 0, R), () => steps(acc, lm.stone, 0, 0, 1.6, F, (x, z) => s.ground(x, z + R), { color: '#a8a090' }));
  // Konsolfries
  const nc = 16;
  for (let k = 0; k < nc; k++) {
    const a = (k / nc) * Math.PI * 2;
    at(a, () => {
      stonePier(acc, lm.ashlar, 0, yS - 0.8, yS - 0.55, 0.06, 0.28, 0.16, { color: '#b8b0a2', c: 0.045, bottom: true });
      stonePier(acc, lm.ashlar, 0, yS - 0.55, yS - 0.28, 0.14, 0.3, 0.32, { color: '#c0b8aa', c: 0.045, bottom: true });
      stonePier(acc, lm.ashlar, 0, yS - 0.28, yS, 0.25, 0.34, 0.54, { color: '#c8c0b2', c: 0.045, bottom: true });
    });
  }
  acc.geo(lm.ashlar, cylGeo(R + 0.55, R + 0.55, 0.16, 24), P(0, yS + 0.08, 0), { color: '#b8b0a2', s: 1.4 });
  // Fachwerk-Wehrgeschoss (Zwölfeck)
  acc.geo(lm.plaster, cylGeo(Rg, Rg, gh, ng, true, Math.PI * 2, -Math.PI / ng), P(0, (yg0 + yg1) / 2, 0), { color: '#eee4cc', s: 2, detail: 'far' });
  const ap = Rg * Math.cos(Math.PI / ng);
  for (let k = 0; k < ng; k++) {
    const a = (k / ng) * Math.PI * 2;
    at(a, () => {
      const fl = 2 * Rg * Math.sin(Math.PI / ng);
      const window = k % 3 === 0;
      const beam = (ax: number, ay: number, bx: number, by: number, w: number, z: number, bend = 0) => {
        acc.beam(lm.wood, [ax, ay, 0.01], [bx, by, 0.01], w, 0.09, { color: fc.timber, detail: 'mid' }, [0, 0, 1]);
        hewn(acc, lm.wood, ax, ay, bx, by, w, { color: fc.timber, z, bend });
      };
      wallPanel(acc, lm.plaster, { x0: -fl / 2, x1: fl / 2, y0: yg0, y1: yg1, color: '#eee4cc', s: 2, seed: 90 + k, wave: 0.07, openings: window ? [{ x0: -0.25, x1: 0.25, y0: yg0 + 1.0, y1: yg0 + 1.8, depth: 0.1 }] : [] });
      beam(-fl / 2, yg0, -fl / 2, yg1, 0.19, 0.075);
      beam(-fl / 2, yg0 + 0.09, fl / 2, yg0 + 0.09, 0.19, 0.085);
      beam(-fl / 2, yg1 - 0.09, fl / 2, yg1 - 0.09, 0.19, 0.085);
      beam(-fl / 2, yg0 + 0.87, fl / 2, yg0 + 0.87, 0.14, 0.06);
      if (window) windowAt(fc, 0, yg0 + 1.0, 0.5, 0.8, { shutters: false, recess: 0.1 });
      else beam(-fl / 2 + 0.06, yg0 + 0.18, fl / 2 - 0.06, yg0 + 0.82, 0.12, 0.05, k % 2 ? 0.05 : -0.05);
    }, ap);
  }
  acc.tone = null;
  let topY = 0;
  const info = buildRoof(acc, roofMat(ctx, def.roofColor), { kind: 'cone', W: Rg * 2, D: Rg * 2, y0: yg1, pitch: 1.02, ovE: 0.5, ovG: 0.5, t: 0.13, s: 1.9, seg: 20 }, { near: roofNearOf(s, def.roofColor) });
  topY = info.yTop;
  // Spitze mit Wimpel
  acc.cylBetween(lm.metal, [0, topY - 0.3, 0], [0, topY + 1.6, 0], 0.035, 6, { color: '#2a2a2c' });
  acc.geo(lm.metal, sphereGeo(0.1, 8, 6), P(0, topY + 0.1, 0), { color: '#c89a38' });
  acc.poly(lm.plain, [[0.03, topY + 1.55, 0], [0.03, topY + 1.15, 0], [0.95, topY + 1.38, 0.04]], { color: '#a8302a' }, undefined, [0, 0, 1]);
  acc.poly(lm.plain, [[0.03, topY + 1.55, 0], [0.03, topY + 1.15, 0], [0.95, topY + 1.38, -0.04]], { color: '#a8302a' }, undefined, [0, 0, -1]);
  pushCollider(s, 0, 0, R * 1.85, R * 1.85, topY + 1.6);
}

// ───────────────────────── Kornspeicher auf Stelzen ─────────────────────────

function buildGranary(def: BuildingDef, ctx: BuildContext, wl: number): void {
  const s = createState(def, ctx, [], 0, wl);
  const { acc, lm, fc } = s;
  const W = def.size[0], D = def.size[1];
  const top = s.Gmax + 0.85;
  // Stelzensteine (Pilzform)
  for (const x of [-W / 2 + 0.45, 0, W / 2 - 0.45]) for (const z of [-D / 2 + 0.45, 0, D / 2 - 0.45]) {
    const g = s.ground(x, z);
    acc.geo(lm.stone, cylGeo(0.17, 0.25, top - 0.12 - (g - 0.2), 9), P(x, (g - 0.2 + top - 0.12) / 2, z), { color: '#a49c90', s: 1.4 });
    acc.geo(lm.stone, cylGeo(0.42, 0.46, 0.13, 12), P(x, top - 0.065, z), { color: '#aaa294', s: 1.4 });
  }
  // Schwellenkranz + Boden
  const tc: PO = { color: fc.timber };
  for (const z of [-D / 2 + 0.45, 0, D / 2 - 0.45]) beamNF(acc, lm.wood, [-W / 2 - 0.05, top + 0.12, z], [W / 2 + 0.05, top + 0.12, z], 0.24, 0.24, fc.timber);
  for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) beamNF(acc, lm.wood, [x, top + 0.26, -D / 2 - 0.12], [x, top + 0.26, D / 2 + 0.12], 0.2, 0.2, fc.timber);
  const Fg = top + 0.38;
  acc.boxY(lm.planks, 0, top + 0.24, Fg, 0, W, D, { color: '#8a6a48', uv: 'face', s: 1.2 });
  // Wände
  const wh = 2.5;
  const gwc = mix(def.wallColor, '#ffffff', 0.18);
  acc.boxY(lm.planks, 0, Fg, Fg + wh, 0, W - 0.1, D - 0.1, { color: gwc, s: 1.6, skip: SKIP_PY, detail: 'far' });
  const gp = 0.92;
  acc.tone = houseTone({ W: W - 0.1, D: D - 0.1, G: Fg - 1.2, F: Fg - 0.5, y0: Fg + wh, tp: Math.tan(gp), hip: false, floorsY: [Fg], jz: 0, jx: 0 });
  for (const side of ['front', 'right', 'back', 'left'] as const) {
    const { m, L } = sideFrame(side, W - 0.1, D - 0.1);
    const front = side === 'front';
    acc.in(m, () => {
      const beam = (ax: number, ay: number, bx: number, by: number, w: number, z: number, bend = 0) => {
        acc.beam(lm.wood, [ax, ay, 0.02], [bx, by, 0.02], w, 0.1, { ...tc, detail: 'mid' }, [0, 0, 1]);
        hewn(acc, lm.wood, ax, ay, bx, by, w, { color: fc.timber, z, bend });
      };
      const door = def.door.offset;
      wallPanel(acc, lm.planks, {
        x0: -L / 2, x1: L / 2, y0: Fg, y1: Fg + wh, color: gwc, s: 1.6, seed: 30 + side.length, wave: 0.03,
        openings: front ? [{ x0: door - 0.5, x1: door + 0.5, y0: Fg, y1: Fg + 1.9, depth: 0.16 }] : [{ x0: -0.25, x1: 0.25, y0: Fg + 1.67, y1: Fg + 2.02, depth: 0.14 }],
      });
      for (const sx of [-1, 1]) beam(sx * (L / 2 - 0.1), Fg, sx * (L / 2 - 0.1), Fg + wh, 0.22, 0.09);
      beam(-L / 2, Fg + wh - 0.09, L / 2, Fg + wh - 0.09, 0.2, 0.1);
      beam(-L / 2, Fg + 0.09, L / 2, Fg + 0.09, 0.2, 0.1);
      if (front) {
        beam(-L / 2, Fg + 1.25, door - 0.66, Fg + 1.25, 0.14, 0.07);
        beam(door + 0.66, Fg + 1.25, L / 2, Fg + 1.25, 0.14, 0.07);
      } else beam(-L / 2, Fg + 1.25, L / 2, Fg + 1.25, 0.14, 0.07);
      for (const sx of [-1, 1]) if (!front || Math.abs(sx * (L / 2 - 1.3) - door) > 0.7) beam(sx * (L / 2 - 0.2), Fg + 0.18, sx * (L / 2 - 1.3), Fg + 1.2, 0.14, 0.06, sx * 0.06);
      if (!front) {
        // Lüftungsluke
        acc.boxAt(lm.dark, 0, Fg + 1.85, 0.004, 0.5, 0.35, 0.01, { detail: 'mid' });
        acc.boxAt(lm.dark, 0, Fg + 1.85, -0.13, 0.5, 0.35, 0.01, { detail: 'detail', cast: false });
        for (let k = 0; k < 3; k++) acc.boxAt(lm.wood, 0, Fg + 1.72 + k * 0.12, 0.02, 0.5, 0.05, 0.03, { color: '#8a6a48' }, 0, 0.5);
        for (const yy of [1.64, 2.06]) hewn(acc, lm.wood, -0.34, Fg + yy, 0.34, Fg + yy, 0.08, { color: fc.timber, z: 0.05 });
      }
    });
  }
  acc.tone = null;
  acc.in(P(0, 0, (D - 0.1) / 2), () => {
    doorway(fc, def.door.offset, Fg, 1.0, 1.9, { staticLeaf: true, recess: 0.05 });
    acc.boxAt(lm.metal, def.door.offset, Fg + 1.0, 0.12, 1.3, 0.1, 0.06, { color: '#2a2a2c' });
    // Holztreppe
    const n = Math.max(2, Math.ceil((Fg - s.ground(def.door.offset, D / 2 + 0.8)) / 0.22));
    const run = 0.28;
    for (let k = 0; k < n; k++) {
      const y = Fg - (k + 1) * ((Fg - s.ground(def.door.offset, D / 2 + 0.8)) / n);
      acc.boxAt(lm.planks, def.door.offset, y + 0.03, 0.25 + k * run, 1.0, 0.06, run + 0.04, { color: '#8a6a48', uv: 'face', s: 1 });
    }
    for (const sx of [-1, 1]) {
      const g = s.ground(def.door.offset + sx * 0.55, D / 2 + 0.25 + n * run);
      beamNF(acc, lm.wood, [def.door.offset + sx * 0.55, Fg - 0.02, 0.1], [def.door.offset + sx * 0.55, g, 0.25 + n * run], 0.08, 0.2, fc.timber);
    }
  });
  const roof = roofParams(def, ctx);
  const info = buildRoof(acc, roof.mat, { kind: 'halfhip', W: W - 0.1, D: D - 0.1, y0: Fg + wh, pitch: 0.92, ovE: 0.55, ovG: 0.4, t: 0.34, hipFrac: 0.48, s: 2.4 }, { ridge: 'thatch', near: roofNearOf(s, 'thatch') });
  for (const side of ['right', 'left'] as const) {
    const { m, L } = sideFrame(side, W - 0.1, D - 0.1);
    acc.in(m, () => {
      const under = (x: number) => info.under((W - 0.1) / 2 - 1e-3, x);
      const zb = 0.48 * ((D - 0.1) / 2) - 0.4;
      const pts: [number, number][] = [[-L / 2, Fg + wh], [L / 2, Fg + wh]];
      if (zb > 0.01) pts.push([zb, under(zb)], [-zb, under(-zb)]);
      else pts.push([0, under(0)]);
      prism(acc, lm.planks, pts, -0.3, 0, { color: gwc, s: 1.6, detail: 'far' });
      const yK = under(Math.max(0, zb));
      wallPanel(acc, lm.planks, { x0: -L / 2, x1: L / 2, y0: Fg + wh, y1: yK, top: (x) => Math.min(yK, under(x)), breaks: zb > 0.01 ? [-zb, zb] : [0], color: gwc, s: 1.6, seed: 44, wave: 0.03 });
      acc.lvl('detail', () => hewn(acc, lm.wood, 0, Fg + wh, 0, yK, 0.18, { color: fc.timber, z: 0.08 }), false);
    });
  }
  pushCollider(s, 0, 0, W, D, info.yTop);
}

// ───────────────────────── Stall (offene Front) ─────────────────────────

function buildStable(def: BuildingDef, ctx: BuildContext, wl: number): void {
  const s = createState(def, ctx, [], 0.3, wl);
  const { acc, lm, fc } = s;
  const W = def.size[0], D = def.size[1];
  const F = s.F, G = s.G;
  const h = 3.0, t = 0.2;
  const tc: PO = { color: fc.timber };
  const wc = mix(def.wallColor, '#ffffff', 0.25);
  acc.boxY(lm.stone, 0, G - 0.5, F, 0, W + 0.14, D + 0.14, { color: PLINTH, s: 2.2, skip: SKIP_NY, grime: plinthGrime(s) });
  // Strohboden
  acc.boxY(lm.straw, 0, F, F + 0.03, 0, W - 0.3, D - 0.3, { color: '#b5a176', s: 1.7 });
  // Rückwand + Seitenwände
  acc.grimeBoxY(lm.planks, 0, F, F + h, -D / 2 + t / 2, W, t, { color: wc, s: 1.7 }, GRIME_BAND, GRIME_F);
  for (const sx of [-1, 1]) acc.grimeBoxY(lm.planks, sx * (W / 2 - t / 2), F, F + h, 0, t, D, { color: wc, s: 1.7 }, GRIME_BAND, GRIME_F);
  // Dachboden (verdeckt die Dachuntersicht)
  acc.boxY(lm.planks, 0, F + h - 0.12, F + h, 0, W, D, { color: shade(wc, 0.85), uv: 'face', s: 1.4 });
  // Front: Pfosten, Rähm, Gatter
  const nb = 5;
  const xs: number[] = [];
  for (let i = 0; i <= nb; i++) xs.push(-W / 2 + 0.12 + ((W - 0.24) * i) / nb);
  for (const x of xs) {
    postNF(acc, lm.wood, x, F, F + h, D / 2 - 0.12, 0.25, fc.timber);
  }
  beamNF(acc, lm.wood, [-W / 2 - 0.12, F + h - 0.14, D / 2 - 0.12], [W / 2 + 0.12, F + h - 0.14, D / 2 - 0.12], 0.28, 0.28, fc.timber);
  for (let i = 0; i < nb; i++) {
    const x0 = xs[i] + 0.12, x1 = xs[i + 1] - 0.12;
    const cx = (x0 + x1) / 2;
    const mid = i === Math.floor(nb / 2);
    if (mid) {
      // geschlossene Stalltür (Klöntür)
      acc.boxAt(lm.planks, cx, F + 0.68, D / 2 - 0.12, x1 - x0, 1.3, 0.06, { color: '#6a4a30', uv: 'face', s: 1.2 });
      acc.beam(lm.wood, [x0 + 0.08, F + 0.15, D / 2 - 0.07], [x1 - 0.08, F + 1.2, D / 2 - 0.07], 0.12, 0.04, { color: '#5a3c24' }, [0, 0, 1]);
      acc.boxAt(lm.wood, cx, F + 1.36, D / 2 - 0.1, x1 - x0 + 0.06, 0.08, 0.14, tc);
    } else {
      for (const yy of [0.5, 0.82, 1.14]) beamNF(acc, lm.wood, [x0 - 0.05, F + yy, D / 2 - 0.12], [x1 + 0.05, F + yy + (yy > 1 ? 0.02 : -0.015), D / 2 - 0.12], 0.08, 0.11, shade(fc.timber, 1.1));
    }
    beamNF(acc, lm.wood, [x0 - 0.02, F + h - 0.8, D / 2 - 0.12], [x0 + 0.62, F + h - 0.24, D / 2 - 0.12], 0.11, 0.13, fc.timber, [0, 0, 1]);
    beamNF(acc, lm.wood, [x1 + 0.02, F + h - 0.8, D / 2 - 0.12], [x1 - 0.62, F + h - 0.24, D / 2 - 0.12], 0.11, 0.13, fc.timber, [0, 0, 1]);
  }
  // Außenseiten: Eckpfosten, Riegel und Deckleisten auf der Verbretterung
  acc.tone = houseTone({ W, D, G, F, y0: F + h, tp: Math.tan(0.62), hip: false, floorsY: [F], jz: 0, jx: 0 });
  for (const side of ['right', 'back', 'left'] as const) {
    const { m, L } = sideFrame(side, W, D);
    acc.in(m, () => {
      for (const sx of [-1, 1]) hewn(acc, lm.wood, sx * (L / 2 - 0.1), F, sx * (L / 2 - 0.1), F + h, 0.24, { color: fc.timber, z: 0.09 });
      for (const yy of [0.1, h * 0.5, h - 0.1]) hewn(acc, lm.wood, -L / 2, F + yy, L / 2, F + yy, 0.18, { color: fc.timber, z: 0.075 });
      const n = Math.round(L / 0.42);
      for (let k = 1; k < n; k++) hewn(acc, lm.wood, -L / 2 + (L * k) / n, F + 0.15, -L / 2 + (L * k) / n, F + h - 0.15, 0.06, { color: shade(wc, 0.92), z: 0.03, c: 0.008 });
    });
  }
  acc.tone = null;
  // Boxenwände, Raufen, Tröge
  for (let i = 1; i < nb; i++) {
    acc.boxY(lm.planks, xs[i], F, F + 1.5, -D / 2 + 1.5, 0.08, 2.8, { color: shade(wc, 0.9), s: 1.4 });
    postNF(acc, lm.wood, xs[i], F, F + h - 0.12, -D / 2 + 2.85, 0.14, fc.timber);
  }
  for (let i = 0; i < nb; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2;
    acc.boxAt(lm.wood, cx, F + 1.7, -D / 2 + 0.45, xs[i + 1] - xs[i] - 0.3, 0.6, 0.5, { color: '#5a4430' }, 0, 0.35);
    acc.geo(lm.straw, sphereGeo(0.32, 10, 6), PS(cx, F + 1.98, -D / 2 + 0.42, (xs[i + 1] - xs[i]) * 1.3, 0.6, 0.9), { color: '#b8a472', s: 0.9 });
    acc.boxY(lm.wood, cx, F, F + 0.5, -D / 2 + 0.55, 0.9, 0.45, { color: '#6a5038' });
    const rr = s.rnd;
    for (let k = 0; k < 4; k++) acc.geo(lm.straw, sphereGeo(0.3, 9, 5), PS(cx + (rr() - 0.5) * 1.4, F + 0.02, (rr() - 0.5) * 2, 1.2, 0.25, 1), { color: '#c0ac7c', s: 0.9 });
  }
  // Dach + Giebel
  const info = buildRoof(acc, roofMat(ctx, def.roofColor), { kind: 'gable', W, D, y0: F + h, pitch: 0.62, ovE: 0.8, ovG: 0.35, t: 0.13, s: 1.6 }, { ridge: 'tile', near: roofNearOf(s, def.roofColor, 0.06), barge: { mat: lm.wood, color: fc.timber } });
  for (const side of ['right', 'left'] as const) {
    acc.in(sideFrame(side, W, D).m, () => {
      const ap = info.under(W / 2 - 1e-3, 0);
      prism(acc, lm.planks, [[-D / 2, F + h], [D / 2, F + h], [0, ap]], -0.25, 0, { color: wc, s: 1.7 });
      acc.boxAt(lm.dark, 0, F + h + 0.75, 0.004, 0.6, 0.5, 0.01, {});
    });
  }
  // Schild an linkem Eckpfosten
  if (def.sign) acc.in(P(0, 0, D / 2), () => hangingSign(fc, xs[1], F + h - 0.35, def.sign!.icon));
  pushCollider(s, 0, 0, W, D, info.yTop);
}
