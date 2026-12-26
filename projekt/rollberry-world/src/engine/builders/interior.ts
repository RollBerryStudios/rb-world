import * as THREE from 'three';
import type { InteriorDef, RegionDef } from '../../data/types';
import type { BuiltArea, Collider, LightKind } from '../types';
import type { MaterialLibrary } from './materials';
import { createBuildContext, finalizeBuildContext, GeometrySink, type BuildContext } from './sink';
import { Kit, GEO, b2mats, boxCol, lp, rotXZ, rngFor, shade, WOOD, type B2Mats } from './b2_kit';
import { flushFx } from './b2_fx';
import { buildFurniture, furnitureOrder, lancetShape, shaftGeo, type FurnEnv } from './furniture';
import { fringeGeo } from './furniture_extras';
import { armsAt, horseshoe, oakCrest, put, ringPull, strapHinge } from './furniture_parts';
import { HERBS, drapeGeo, herbGeo, pot, tankard, tongsGeo } from './goods';
import { doormat, dressedWindow, floorSheet, masonrySheet, plasterField, wallShade } from './interior_shell';
import { buildWorldObjects } from './worldObjects';
import { sharedNoise } from '../../core/noise';

/**
 * Teil B2 – vollständig eingerichtete Innenräume.
 * Lokale Koordinaten: Raummitte = (0,0), Boden y = 0, Eingangstür in der Südwand (+z) bei x = 0.
 * Ergebnis: BuiltArea mit doors.exit (Drehpunkt der Eingangstür, öffnet nach innen), Lichtankern aus
 * InteriorDef.lights, Collidern (Wände 'wall', Möbel 'furniture') und groundAt = 0.
 */
/**
 * @param quality Qualitätsstufe beim Aufbau: Wandschmuck, Spinnweben und Lichtflecken am Boden gibt es nur auf Hoch
 *                (Pixelkosten in vollen Räumen); ohne Angabe wie Hoch. Innenräume werden beim ersten Betreten gebaut.
 */
export function buildInteriorArea(region: RegionDef, areaId: string, mats: MaterialLibrary, cell = 16, quality: 'low' | 'medium' | 'high' | 'ultra' = 'high'): BuiltArea {
  const area = region.areas.find((a) => a.id === areaId);
  const def = area?.interior;
  if (!def) throw new Error(`Innenraum ${areaId} unbekannt`);
  const ctx = createBuildContext(mats);
  ctx.groundAt = () => 0;
  const b2 = b2mats(mats);
  const temple = def.ambient === 'temple' || def.height > 5;
  const spring = temple ? def.height - 1.8 : def.height;
  const env: FurnEnv = { ctx, mats, b2, def, region, areaId, W: mats.vertexColorWood, VC: mats.vertexColor, spring };

  const openings = buildShell(def, ctx, b2, temple, spring);

  // Möbel (Kisten/Fässer an Truhenpositionen überspringen – die Truhe bringt ihr eigenes Modell mit)
  const chests = region.chests.filter((c) => c.area === areaId);
  const list = [...def.furniture].sort((a, b) => furnitureOrder(a.type) - furnitureOrder(b.type));
  for (const f of list) {
    if (['crate', 'barrel', 'chest_decor'].includes(f.type) && chests.some((c) => Math.hypot(c.pos[0] - f.pos[0], c.pos[1] - f.pos[1]) < 0.35)) continue;
    buildFurniture(f, env);
  }
  if (quality === 'high' || quality === 'ultra') {
    if (!temple && def.walls !== 'cave') roomDecor(def, env, openings);
    lightPools(def, ctx);
  }

  // Lichtanker
  for (const l of def.lights) {
    ctx.lights.push({
      pos: new THREE.Vector3(l.pos[0], l.pos[1], l.pos[2]),
      color: new THREE.Color(l.color).getHex(),
      intensity: l.intensity,
      distance: l.distance,
      kind: lightKind(def, l.color, l.pos, l.intensity, !!l.flicker),
      flicker: !!l.flicker,
    });
  }

  buildWorldObjects(region, areaId, ctx);
  pruneColliders(region, areaId, def, ctx.colliders);
  flushFx(ctx);

  // Tageslicht der Fenster/Türöffnung nachts dimmen
  const dayEm = new THREE.Color('#cfe0ff');
  const nightEm = new THREE.Color('#1a2440');
  const dayOut = new THREE.Color('#e8eef0');
  const nightOut = new THREE.Color('#0c1220');
  const shaftBase = b2.shaft.opacity;
  ctx.updaters.push((_dt, u) => {
    const nf = u.nightFactor;
    mats.daylightWindow.emissive.copy(dayEm).lerp(nightEm, nf);
    mats.daylightWindow.emissiveIntensity = 0.9 * (1 - nf) + 0.35 * nf;
    b2.outside.color.copy(dayOut).lerp(nightOut, nf);
    b2.shaft.opacity = shaftBase * (1 - nf);
  });

  const built = finalizeBuildContext(ctx, cell);
  built.root.name = `interior:${def.id}`;
  return built;
}

function lightKind(def: InteriorDef, color: string, pos: [number, number, number], intensity: number, flicker: boolean): LightKind {
  const c = new THREE.Color(color);
  if (c.b > c.r * 1.05 || (c.g > c.r * 1.05 && c.g >= c.b)) return 'magic';
  if (def.furniture.some((f) => f.type === 'forge' && Math.hypot(f.pos[0] - pos[0], f.pos[1] - pos[2]) < 1.8)) return 'forge';
  if (flicker && intensity >= 1.5) return 'fire';
  return 'candle';
}

// ───────────────────────────── Raumhülle ─────────────────────────────

type Side = 'n' | 's' | 'e' | 'w';

interface Opening {
  u: number;
  w: number;
  y0: number;
  y1: number;
  kind: 'window' | 'door';
}

const T = 0.4;
/** Putzton der Innenräume */
const PLASTER = '#e6dac2';
/** Einrichtung, die nicht auf dem Boden steht (kein Bodenschatten) */
const NO_FLOOR_SHADOW = new Set(['mug_set', 'plates', 'candle', 'papers', 'scales', 'bread_basket', 'banner', 'map_wall', 'tool_wall', 'antlers', 'herb_rack', 'hanging_goods', 'lantern_hanging', 'cobweb', 'stained_window', 'rug', 'rune_glow', 'stairs_down']);

function buildShell(def: InteriorDef, ctx: BuildContext, b2: B2Mats, temple: boolean, spring: number): Record<Side, Opening[]> {
  const mats = ctx.mats;
  const [W, D] = def.size;
  const H = def.height;
  const hw = W / 2;
  const hd = D / 2;
  const k = new Kit(ctx.sink);
  const cave = def.walls === 'cave';
  const crypt = cave;

  // ── Boden
  const floorMat =
    def.floor === 'wood' ? mats.planks('#a48a6c') : def.floor === 'flagstone' ? mats.flagstone : def.floor === 'stone' ? mats.cobble : mats.color('#5a4634', 0.97);
  const floorUv = { uvScale: def.floor === 'wood' ? 2.4 : 2.8, cast: false };
  const hole = def.floorHoles?.[0];

  // sichtbare Bodenfläche: feines Netz mit Verschattung unter Möbeln – vor dem Unterbau, damit er dahinter verworfen wird
  const [floorVC, floorColor] =
    def.floor === 'wood' ? [b2.planksVC, '#a48a6c'] : def.floor === 'flagstone' ? [b2.flagVC, '#d0c8bc'] : def.floor === 'stone' ? [b2.cobbleVC, '#c8c0b4'] : [ctx.mats.vertexColor, '#5a4a3a'];
  floorSheet(k, floorVC, W + 0.04, D + 0.04, floorColor, hole, def.furniture.filter((f) => !NO_FLOOR_SHADOW.has(f.type)).map((f) => ({ x: f.pos[0], z: f.pos[1], r: Math.min(1.3, (FURN_RADIUS[f.type] ?? 0.5) * 0.85) * (f.scale ?? 1) })), floorUv.uvScale);

  // Unterbau
  if (!hole) k.boxB(floorMat, W + 2 * T, 0.2, D + 2 * T, 0, -0.2, 0, floorUv);
  else {
    // Boden um eine Aussparung herum (Treppenschacht): vier Streifen
    const fx0 = -W / 2 - T, fx1 = W / 2 + T, fz0 = -D / 2 - T, fz1 = D / 2 + T;
    const hx0 = hole.x - hole.w / 2, hx1 = hole.x + hole.w / 2, hz0 = hole.z - hole.d / 2, hz1 = hole.z + hole.d / 2;
    const strip = (x0: number, x1: number, z0: number, z1: number) => {
      if (x1 - x0 > 0.01 && z1 - z0 > 0.01) k.boxB(floorMat, x1 - x0, 0.2, z1 - z0, (x0 + x1) / 2, -0.2, (z0 + z1) / 2, floorUv);
    };
    strip(fx0, fx1, fz0, hz0);
    strip(fx0, fx1, hz1, fz1);
    strip(fx0, hx0, hz0, hz1);
    strip(hx1, fx1, hz0, hz1);
  }

  // ── Wandmaterial
  const wallMat = def.walls === 'plaster_timber' ? mats.plaster('#efe2c6') : def.walls === 'wood' ? mats.planks('#9a7a58') : temple ? mats.ashlar : def.walls === 'stone' ? mats.stoneWall : mats.stoneDark;

  // ── Öffnungen
  const win = temple ? { w: 1.1, h: 3.0, sill: 1.6 } : def.walls === 'stone' ? { w: 1.0, h: 1.15, sill: 1.15 } : { w: 1.0, h: 1.25, sill: 0.95 };
  const door = crypt ? { w: 1.7, h: 2.5 } : { w: 1.3, h: 2.25 };
  const openings: Record<Side, Opening[]> = { n: [], s: [], e: [], w: [] };
  const sign: Record<Side, number> = { n: 1, s: -1, e: 1, w: -1 };
  for (const w of def.windows) openings[w.wall].push({ u: sign[w.wall] * w.offset, w: win.w, y0: win.sill, y1: win.sill + win.h, kind: 'window' });
  const hasDoor = def.entrance !== 'none';
  if (hasDoor) openings.s.push({ u: 0, w: door.w, y0: 0, y1: door.h, kind: 'door' });

  const sides: { side: Side; ox: number; oz: number; ry: number; L: number; ext: number }[] = [
    { side: 'n', ox: 0, oz: -hd, ry: 0, L: W, ext: T },
    { side: 's', ox: 0, oz: hd, ry: Math.PI, L: W, ext: T },
    { side: 'e', ox: hw, oz: 0, ry: -Math.PI / 2, L: D, ext: 0 },
    { side: 'w', ox: -hw, oz: 0, ry: Math.PI / 2, L: D, ext: 0 },
  ];

  for (const sd of sides) {
    const wk = k.at(sd.ox, 0, sd.oz, sd.ry);
    const ops = openings[sd.side].sort((a, b) => a.u - b.u);
    if (cave) caveWall(wk, mats, b2, sd.L, H, ops, sd.ext, hashSide(sd.side));
    else wallPieces(wk, wallMat, sd.L, H, ops, sd.ext, temple);
    if (def.walls === 'plaster_timber') timberFrame(wk, mats, b2, sd.L, H, ops);
    else if (temple) masonrySheet(wk, b2.ashlarVC, sd.L, H, ops, '#e0dad0', 0.004, 2.2);
    else if (def.walls === 'stone') masonrySheet(wk, b2.stoneVC, sd.L, H, ops, '#cfc8bc', 0.022, 2.2);
    if (def.walls === 'stone' && !temple) stoneTrim(wk, mats, sd.L, H, ops);
    if (temple) templeTrim(wk, mats, sd.L, H, ops, spring);
    for (const op of ops) if (op.kind === 'window') windowAt(wk, mats, b2, def, op, temple, rngFor(`${def.id}|${sd.side}|${op.u}`));
    // Collider (Wanddicke + Reserve nach außen)
    const tc = 0.45;
    const doorOp = ops.find((o) => o.kind === 'door');
    const pieces: [number, number][] = doorOp ? [[-sd.L / 2 - sd.ext, doorOp.u - doorOp.w / 2], [doorOp.u + doorOp.w / 2, sd.L / 2 + sd.ext]] : [[-sd.L / 2 - sd.ext, sd.L / 2 + sd.ext]];
    for (const [u0, u1] of pieces) {
      const [x, z] = rotXZ(sd.ox, sd.oz, sd.ry, (u0 + u1) / 2, -tc);
      ctx.colliders.push(boxCol(x, z, (u1 - u0) / 2, tc, sd.ry, -0.2, H + 0.3, 'wall'));
    }
    if (doorOp) {
      const [x, z] = rotXZ(sd.ox, sd.oz, sd.ry, doorOp.u, -tc);
      ctx.colliders.push(boxCol(x, z, doorOp.w / 2, tc, sd.ry, doorOp.y1, H + 0.3, 'wall'));
      // geschlossene Tür: man kann nicht durch die Türöffnung hinauslaufen (die Tür benutzt man mit E).
      // Gruft: Die Treppe führt durch die Öffnung hinauf – dort schließt der Gang selbst ab (siehe stairs_up).
      if (!crypt) ctx.colliders.push(boxCol(x, z, doorOp.w / 2, tc, sd.ry, -0.2, doorOp.y1, 'wall'));
    }
  }

  // ── Decke
  if (cave) {
    caveCeiling(k, mats, b2, W, D, H);
  } else if (temple) {
    vault(k, mats, def, W, D, spring, H - spring);
  } else {
    const ceilMat = mats.planks(def.walls === 'stone' ? '#6a5442' : '#8a6a4c');
    k.boxB(ceilMat, W + 2 * T, 0.1, D + 2 * T, 0, H, 0, { uvScale: 2.4, cast: false });
    const alongX = W <= D; // Balken spannen über die kürzere Seite
    const span = alongX ? W : D;
    const other = alongX ? D : W;
    const n = Math.max(2, Math.round(other / 1.35));
    for (let i = 0; i < n; i++) {
      const c = -other / 2 + (i + 0.5) * (other / n);
      if (alongX) k.boxB(mats.timber, span + 0.1, 0.24, 0.2, 0, H - 0.24, c, { uvScale: 1.2 });
      else k.boxB(mats.timber, 0.2, 0.24, span + 0.1, c, H - 0.24, 0, { uvScale: 1.2 });
    }
    // Unterzug in großen Räumen
    if (other > 10) {
      if (alongX) k.boxB(mats.timber, 0.28, 0.3, other, 0, H - 0.54, 0, { uvScale: 1.2 });
      else k.boxB(mats.timber, other, 0.3, 0.28, 0, H - 0.54, 0, { uvScale: 1.2 });
    }
  }

  // ── Trennwände
  for (const p of def.partitions ?? []) partition(ctx, k, mats, def, p, H);

  // ── Eingangstür / Gittertor
  if (hasDoor) entranceDoor(ctx, mats, b2, hd, door, crypt);
  if (hasDoor && !crypt) {
    // „Draußen“ hinter der Tür
    k.box(b2.outside, door.w + 1.2, door.h + 0.8, 0.02, 0, (door.h + 0.8) / 2 - 0.1, hd + T + 0.8, { cast: false, recv: false });
    k.boxB(mats.cobble, door.w + 1.2, 0.05, 1.0, 0, -0.05, hd + T + 0.3, { cast: false });
    // Fußabtreter
    doormat(k, mats.vertexColor, 0, hd - 0.45);
  }
  return openings;
}

// ───────────────────────────── LOOK: Lichtstimmung ─────────────────────────────

let poolMat: THREE.MeshBasicMaterial | null = null;
/** additiver, weicher Lichtfleck (Vertex-Farbe = Lichtfarbe × Stärke) – EIN Material für alle Räume */
function lightPoolMaterial(): THREE.MeshBasicMaterial {
  if (poolMat) return poolMat;
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.7, 'rgba(255,255,255,0.15)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  poolMat = new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, name: 'look.lightPool' });
  return poolMat;
}

/**
 * Warme Lichtflecken auf dem Boden unter den vorhandenen Lichtern (Herd, Esse, Laternen, Kerzen): verstärkt die
 * Lichtstimmung ohne zusätzliche Punktlichter. Ein additiver Drawcall je Raum, nur Optik.
 */
function lightPools(def: InteriorDef, ctx: BuildContext): void {
  if (!def.lights.length) return;
  const k = new Kit(ctx.sink, undefined, 'detail');
  const mat = lightPoolMaterial();
  const c = new THREE.Color();
  for (const l of def.lights) {
    const [x, y, z] = l.pos;
    if (y > 5) continue;
    const r = Math.min(3.2, Math.max(1.1, l.distance * (l.flicker ? 0.3 : 0.24)));
    const f = Math.min(0.24, Math.max(0.07, l.intensity * (l.flicker ? 0.07 : 0.06)));
    c.set(l.color).multiplyScalar(f);
    k.part(GEO.circle(24), mat, x, 0.014, z, r, r, 1, { rx: -Math.PI / 2, uv: 'keep', color: c, cast: false, recv: false });
  }
}

// ───────────────────────────── LOOK: Wandschmuck & Spinnweben ─────────────────────────────

/** Platzbedarf (Radius, m) von Möbeln an der Wand – Wandschmuck hält Abstand */
const FURN_RADIUS: Record<string, number> = {
  stairs: 2.4, stairs_down: 2.0, stairs_up: 2.0, bar_counter: 2.2, counter: 1.7, goods_shelf: 1.3, bookshelf: 1.1, bottle_shelf: 1.5,
  keg_rack: 1.1, fireplace: 1.5, bed: 1.2, bed_double: 1.4, wardrobe: 0.9, cupboard: 0.9, desk: 1.1, map_wall: 1.2, banner: 0.9,
  antlers: 0.7, tool_wall: 1.3, weapon_rack: 1.1, herb_rack: 1.1, jar_shelf: 1.1, forge: 1.6, workbench: 1.3, stained_window: 1.3,
  statue_goddess: 1.0, altar: 1.6, spinning_wheel: 0.8, loom: 1.4, lectern: 0.6, armor_stand: 0.7, ladder: 0.8, door_back: 1.0, shelf: 0.9,
  cauldron: 0.9, bellows: 0.8, quench_tub: 0.7, grindstone: 0.7, chest_decor: 0.7, platform_step: 1.0,
};

/**
 * Gemütlicher Wandschmuck je Raumart auf freien Wandstücken (abseits von Öffnungen, Ecken und Möbeln) plus
 * Spinnweben in zwei oberen Ecken. Nur Optik: keine Collider, keine begehbaren Flächen. Detailstufe 'detail'.
 */
function roomDecor(def: InteriorDef, env: FurnEnv, openings: Record<Side, Opening[]>): void {
  const [W, D] = def.size;
  const hw = W / 2, hd = D / 2;
  const H = def.height;
  const rnd = rngFor(`decor|${def.id}`);
  const sides: { side: Side; ox: number; oz: number; ry: number; L: number }[] = [
    { side: 'n', ox: 0, oz: -hd, ry: 0, L: W },
    { side: 'e', ox: hw, oz: 0, ry: -Math.PI / 2, L: D },
    { side: 'w', ox: -hw, oz: 0, ry: Math.PI / 2, L: D },
    { side: 's', ox: 0, oz: hd, ry: Math.PI, L: W },
  ];
  const holes = def.floorHoles ?? [];
  const free = (sd: (typeof sides)[number], u: number): boolean => {
    if (Math.abs(u) > sd.L / 2 - 1.0) return false;
    if (openings[sd.side].some((o) => Math.abs(o.u - u) < o.w / 2 + 0.75)) return false;
    const [x, z] = rotXZ(sd.ox, sd.oz, sd.ry, u, 0.35);
    for (const f of def.furniture) {
      const r = FURN_RADIUS[f.type] ?? 0.55;
      if (Math.hypot(f.pos[0] - x, f.pos[1] - z) < r + 0.55) return false;
    }
    for (const hl of holes) if (Math.abs(hl.x - x) < hl.w / 2 + 1 && Math.abs(hl.z - z) < hl.d / 2 + 1) return false;
    for (const p of def.partitions ?? []) {
      // Abstand zur Trennwand (Strecke a–b)
      const ax = p.a[0], az = p.a[1], bx = p.b[0], bz = p.b[1];
      const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
      if (Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z) < 0.9) return false;
    }
    return true;
  };
  const kinds = DECOR[def.ambient] ?? [];
  let placed = 0;
  if (kinds.length) {
    for (const sd of sides) {
      if (placed >= 3) break;
      const cand: number[] = [];
      for (let u = -sd.L / 2 + 1.0; u <= sd.L / 2 - 1.0; u += 0.25) if (free(sd, u)) cand.push(u);
      if (!cand.length) continue;
      const u = cand[Math.floor(rnd() * cand.length)];
      const k = new Kit(env.ctx.sink, undefined, 'detail', { x: rotXZ(sd.ox, sd.oz, sd.ry, u, 0)[0], z: rotXZ(sd.ox, sd.oz, sd.ry, u, 0)[1] }).at(sd.ox, 0, sd.oz, sd.ry).at(u, 0, 0);
      DECOR_BUILD[kinds[placed % kinds.length]](env, k, rnd, H);
      placed++;
    }
  }
  // Spinnweben in zwei oberen Ecken (nicht in Laden und Rathaus-Erdgeschoss: dort wird geputzt)
  if (def.ambient !== 'shop' && def.id !== 'townhall' && def.id !== 'house_mahlstein') {
    const corners: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    const a = Math.floor(rnd() * 4);
    for (const c of [corners[a], corners[(a + 2) % 4]]) {
      buildFurniture({ type: 'cobweb', pos: [c[0] * (hw - 0.3), c[1] * (hd - 0.3)], variant: Math.floor(rnd() * 2) } as InteriorDef['furniture'][number], env);
    }
  }
}

type DecorKind = 'plates' | 'tapestry' | 'herbs' | 'smith' | 'sampler' | 'map';
const DECOR: Record<string, DecorKind[]> = {
  tavern: ['plates', 'sampler', 'plates'],
  home: ['plates', 'sampler'],
  hall: ['tapestry', 'map'],
  shop: ['plates', 'herbs'],
  herbs: ['herbs', 'herbs', 'sampler'],
  forge: ['smith', 'smith'],
};

const DECOR_BUILD: Record<DecorKind, (e: FurnEnv, k: Kit, rnd: () => number, H: number) => void> = {
  // Tellerbord mit aufgestellten Tellern und hängenden Krügen
  plates(e, k, rnd) {
    const y = 1.78;
    k.boxB(e.W, 1.24, 0.035, 0.17, 0, y, 0.12, { color: WOOD.mid });
    k.boxB(e.W, 1.24, 0.022, 0.018, 0, y + 0.035, 0.19, { color: WOOD.dark });
    k.boxB(e.W, 1.24, 0.09, 0.025, 0, y - 0.09, 0.07, { color: WOOD.dark });
    for (const sx of [-1, 1]) k.geo(shelfBracket(), e.W, sx * 0.48, y, 0.06, 1, 1, 1, { color: WOOD.dark });
    const glaze = [['#dcd4c0', '#3c587e'], ['#3c587e', '#d8d0bc'], ['#a8623a', '#d8c8a4'], ['#dcd4c0', '#7a4a34']] as const;
    for (let i = 0; i < 4; i++) put(k, plateOf(glaze[Math.floor(rnd() * glaze.length)]), e.b2.gloss, -0.42 + i * 0.28, y + 0.17, 0.095, { rx: Math.PI / 2 - 0.18 });
    for (const x of [-0.3, 0.05, 0.36]) {
      k.part(GEO.torus(0.2, 4, 8, Math.PI * 1.4), e.b2.metal, x, y - 0.025, 0.16, 0.018, 0.018, 0.018, { ry: Math.PI / 2, color: '#3a3a3a' });
      put(k, tankard(x > 0.2 ? 'pewter' : 'wood'), x > 0.2 ? e.b2.metal : e.VC, x, y - 0.17, 0.15, { rx: 0.12, ry: -0.6 + rnd() * 1.2 });
    }
  },
  // Wandteppich mit Borte und Wappenbaum
  tapestry(e, k, rnd, H) {
    const top = Math.min(H - 0.35, 2.7);
    const w = 1.1, h = 1.5;
    const base = ['#34406a', '#5c3238', '#3a5240'][Math.floor(rnd() * 3)];
    k.cyl(e.W, 0.02, w + 0.24, 0, top, 0.1, { rz: Math.PI / 2, seg: 10, color: WOOD.dark });
    for (const sx of [-1, 1]) k.sphere(e.b2.gold, 0.032, 0.032, 0.032, sx * (w / 2 + 0.13), top, 0.1);
    put(k, drapeGeo(w, h, 1.5, 0.014, base, { border: '#b89a50', trim: '#b89a50' }), e.b2.fabricVC, 0, top - 0.012, 0.1);
    const ek = k.at(0, top - h * 0.5, 0.122);
    ek.geo(oakCrest(), e.b2.fabricVC, 0, 0, 0, 1.05, 1.05, 0.6, { color: '#c2a45c' });
    put(k, fringeGeo(w - 0.04), e.VC, 0, top - h - 0.008, 0.1, { rx: Math.PI / 2 });
  },
  // Kräuterstange mit Bündeln
  herbs(e, k, rnd) {
    k.cyl(e.W, 0.018, 1.24, 0, 2.15, 0.2, { rz: Math.PI / 2, seg: 9, color: WOOD.dark });
    for (const sx of [-1, 1]) k.geo(shelfBracket(), e.W, sx * 0.55, 2.17, 0.06, 1, 1, 1.1, { color: WOOD.dark });
    for (let i = 0; i < 6; i++) put(k, herbGeo(HERBS[Math.floor(rnd() * HERBS.length)], 0.25 + Math.floor(rnd() * 3) * 0.05, i % 3), e.b2.leaf, -0.46 + i * 0.185, 2.135, 0.2, { ry: rnd() * 6 });
  },
  // Hufeisen am Brett, gekreuzte Hämmer und Zangen darunter
  smith(e, k) {
    k.boxB(e.W, 1.06, 0.2, 0.04, 0, 1.74, 0.045, { color: WOOD.dark });
    for (let i = 0; i < 4; i++) {
      k.rod(e.b2.metal, -0.36 + i * 0.24, 1.88, 0.06, -0.36 + i * 0.24, 1.89, 0.11, 0.006, { seg: 6, color: '#3a3936' });
      horseshoe(e, k, -0.36 + i * 0.24, 1.82, 0.082, 0.062, { rz: Math.PI });
    }
    for (const sx of [-1, 1]) put(k, tongsGeo(), e.b2.metal, sx * 0.2, 1.7, 0.09, { rz: sx * 0.06 }, 0.9);
    armsAt(e, k, 'hammer', 0, 1.33, 0.09, { rz: Math.PI, ry: Math.PI / 2 }, ['#6a6c70', '#6a4428', '#55524c']);
  },
  // gerahmtes Stickbild (Muster aus der Teppichtextur)
  sampler(e, k, rnd) {
    const y = 1.75;
    // Muster eines Teppichs, der im Raum schon liegt (gleiches Material → kein zusätzlicher Drawcall)
    const rug = e.def.furniture.find((f) => f.type === 'rug' && f.variant !== 1);
    const v = rug ? (rug.pos[0] > 0 ? 2 : 0) : rnd() < 0.5 ? 0 : 2;
    pictureFrame(e, k, 0.64, 0.46, y);
    k.box(e.b2.rug(v), 0.56, 0.38, 0.01, 0, y, 0.07, { uv: 'keep' });
  },
  // gerahmte Landkarte
  map(e, k) {
    const y = 1.7;
    pictureFrame(e, k, 1.0, 0.74, y);
    k.box(e.b2.map, 0.92, 0.66, 0.01, 0, y, 0.07, { uv: 'keep' });
  },
};

const plateOf = ([glaze, band]: readonly [string, string]): THREE.BufferGeometry => pot('plate', glaze, band);

/** Bilderrahmen mit Goldleiste, hängt an einem Nagel */
function pictureFrame(e: FurnEnv, k: Kit, w: number, h: number, y: number): void {
  for (const s of [-1, 1]) {
    k.box(e.W, w + 0.08, 0.055, 0.045, 0, y + s * (h / 2), 0.075, { color: WOOD.dark });
    k.box(e.W, 0.055, h, 0.045, s * (w / 2), y, 0.075, { color: WOOD.dark });
    k.box(e.b2.gold, w - 0.05, 0.01, 0.012, 0, y + s * (h / 2 - 0.032), 0.088);
    k.box(e.b2.gold, 0.01, h - 0.05, 0.012, s * (w / 2 - 0.032), y, 0.088);
    k.rod(e.VC, s * w * 0.3, y + h / 2, 0.07, 0, y + h / 2 + 0.12, 0.075, 0.003, { seg: 4, color: '#a08a5a' });
  }
  k.sphere(e.b2.metal, 0.009, 0.009, 0.009, 0, y + h / 2 + 0.122, 0.078, { color: '#8a7444' });
}

/** geschwungene Konsole, Oberkante y = 0, ragt 0,15 nach +Z */
function shelfBracket(): THREE.BufferGeometry {
  return GEO.custom('shelfBracket', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.15, 0);
    s.lineTo(0.15, -0.025);
    s.bezierCurveTo(0.09, -0.03, 0.1, -0.08, 0.05, -0.09);
    s.bezierCurveTo(0.03, -0.1, 0.03, -0.15, 0, -0.17);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 6 });
    g.translate(0, 0, -0.012);
    g.rotateY(-Math.PI / 2);
    return g;
  });
}

function hashSide(s: Side): number {
  return { n: 1, s: 2, e: 3, w: 4 }[s];
}

/** Wandflächen um Öffnungen herum (Wandrahmen: lokale X entlang der Wand, +Z in den Raum, Innenfläche z=0) */
function wallPieces(k: Kit, mat: THREE.Material, L: number, H: number, ops: Opening[], ext: number, pointed: boolean): void {
  let cur = -L / 2 - ext;
  const piece = (u0: number, u1: number, y0: number, y1: number) => {
    if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
    k.boxB(mat, u1 - u0, y1 - y0, T, (u0 + u1) / 2, y0, -T / 2, { uvScale: 2.2, sharp: true });
  };
  for (const op of ops) {
    const a = op.u - op.w / 2;
    const b = op.u + op.w / 2;
    piece(cur, a, 0, H);
    piece(a, b, 0, op.y0);
    piece(a, b, op.y1, H);
    if (pointed && op.kind === 'window') spandrels(k, mat, op);
    cur = b;
  }
  piece(cur, L / 2 + ext, 0, H);
}

/** Füllstücke über dem Spitzbogen (rechteckige Öffnung → Lanzette) */
function spandrels(k: Kit, mat: THREE.Material, op: Opening): void {
  const w = op.w;
  const h = op.y1 - op.y0;
  const archH = Math.sqrt(w * w - (w / 2) * (w / 2));
  const yS = h - archH;
  const g = GEO.custom(`spandrel${w}|${h}`, () => {
    const left = new THREE.Shape();
    left.moveTo(-w / 2, yS);
    left.lineTo(-w / 2, h);
    left.lineTo(0, h);
    left.absarc(w / 2, yS, w, (2 * Math.PI) / 3, Math.PI, false);
    const right = new THREE.Shape();
    right.moveTo(w / 2, yS);
    right.lineTo(w / 2, h);
    right.lineTo(0, h);
    right.absarc(-w / 2, yS, w, Math.PI / 3, 0, true);
    return new THREE.ExtrudeGeometry([left, right], { depth: T, bevelEnabled: false, curveSegments: 10 });
  });
  k.geo(g, mat, op.u, op.y0, -T, 1, 1, 1, { uvScale: 2.2 });
}

/** Fachwerk auf der Innenseite: Schwelle, Rähm, Ständer, Riegel, Streben */
function timberFrame(k: Kit, mats: MaterialLibrary, b2: B2Mats, L: number, H: number, ops: Opening[]): void {
  const M = mats.timber;
  const z = 0.03;
  const dd = 0.075;
  const add = (w: number, h: number, x: number, y: number, o: { rz?: number } = {}) => k.box(M, w, h, dd, x, y, z, { uvScale: 1.2, rz: o.rz });
  // Schwelle (unterbrochen an Türen) & Rähm
  const doorOps = ops.filter((o) => o.kind === 'door');
  let cur = -L / 2;
  for (const d of doorOps) {
    if (d.u - d.w / 2 > cur) add(d.u - d.w / 2 - cur, 0.2, (cur + d.u - d.w / 2) / 2, 0.1);
    cur = d.u + d.w / 2;
  }
  add(L / 2 - cur, 0.2, (cur + L / 2) / 2, 0.1);
  add(L, 0.22, 0, H - 0.11);
  // Ständer
  const posts = new Set<number>();
  posts.add(-L / 2 + 0.1);
  posts.add(L / 2 - 0.1);
  for (const o of ops) {
    posts.add(o.u - o.w / 2 - 0.09);
    posts.add(o.u + o.w / 2 + 0.09);
  }
  let sorted = [...posts].sort((a, b) => a - b);
  // Lücken auffüllen (max. 1.7 m)
  const filled: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    filled.push(sorted[i]);
    if (i + 1 < sorted.length) {
      const gap = sorted[i + 1] - sorted[i];
      const mid = (sorted[i] + sorted[i + 1]) / 2;
      const inOpening = ops.some((o) => mid > o.u - o.w / 2 && mid < o.u + o.w / 2);
      if (!inOpening && gap > 1.7) {
        const m = Math.ceil(gap / 1.6);
        for (let j = 1; j < m; j++) filled.push(sorted[i] + (gap * j) / m);
      }
    }
  }
  sorted = filled.sort((a, b) => a - b);
  for (const u of sorted) {
    if (ops.some((o) => u > o.u - o.w / 2 - 0.02 && u < o.u + o.w / 2 + 0.02)) continue;
    add(0.18, H - 0.42, u, 0.2 + (H - 0.42) / 2);
  }
  // Riegel
  const rails = [0.95, Math.min(2.3, H - 0.8)];
  for (const ry of rails) {
    for (let i = 0; i + 1 < sorted.length; i++) {
      const a = sorted[i] + 0.09;
      const b = sorted[i + 1] - 0.09;
      if (b - a < 0.05) continue;
      const mid = (a + b) / 2;
      if (ops.some((o) => mid > o.u - o.w / 2 && mid < o.u + o.w / 2 && ry > o.y0 - 0.12 && ry < o.y1 + 0.12)) continue;
      add(b - a, 0.14, mid, ry);
    }
  }
  // Putzfelder zwischen den Hölzern (Fenster und Türen ausgespart)
  const wall = wallShade(L, H);
  const bands: [number, number][] = [[0.2, rails[0] - 0.07], [rails[0] + 0.07, rails[1] - 0.07], [rails[1] + 0.07, H - 0.22]];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i] + 0.09, b = sorted[i + 1] - 0.09, mid = (a + b) / 2;
    const op = ops.find((o) => mid > o.u - o.w / 2 && mid < o.u + o.w / 2);
    if (!op) for (const [y0, y1] of bands) plasterField(k, b2.plasterVC, a, b, y0, y1, PLASTER, wall);
    else {
      if (op.y0 > 0.3) plasterField(k, b2.plasterVC, a, b, 0.2, op.y0, PLASTER, wall);
      plasterField(k, b2.plasterVC, a, b, op.y1, H - 0.22, PLASTER, wall);
    }
  }
  // Streben in freien Feldern
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i] + 0.09;
    const b = sorted[i + 1] - 0.09;
    const mid = (a + b) / 2;
    if (b - a < 0.7) continue;
    if (ops.some((o) => mid > o.u - o.w / 2 - 0.3 && mid < o.u + o.w / 2 + 0.3)) continue;
    // Streben nur in jedem zweiten Feld, abwechselnd unten (Fußstrebe) und oben (Kopfstrebe)
    const dir = mid < 0 ? 1 : -1;
    if (i % 2 === 0) {
      k.rod(M, dir > 0 ? a : b, 0.2, z, dir > 0 ? b : a, rails[0] - 0.07, z, 0.13, { d: dd, uvScale: 1.2 });
    } else {
      const y2 = rails[0] + 0.07;
      const y3 = rails[1] - 0.07;
      if (y3 - y2 > 0.5) k.rod(M, dir > 0 ? b : a, y2, z, dir > 0 ? a : b, y3, z, 0.13, { d: dd, uvScale: 1.2 });
    }
  }
}

function stoneTrim(k: Kit, mats: MaterialLibrary, L: number, H: number, ops: Opening[]): void {
  k.box(mats.timber, L, 0.24, 0.12, 0, H - 0.12, 0.04, { uvScale: 1.2 });
  let cur = -L / 2;
  for (const d of ops.filter((o) => o.kind === 'door')) {
    if (d.u - d.w / 2 > cur) k.boxB(mats.stoneDark, d.u - d.w / 2 - cur, 0.35, 0.1, (cur + d.u - d.w / 2) / 2, 0, 0.03, { uvScale: 1.6 });
    cur = d.u + d.w / 2;
  }
  k.boxB(mats.stoneDark, L / 2 - cur, 0.35, 0.1, (cur + L / 2) / 2, 0, 0.03, { uvScale: 1.6 });
}

function templeTrim(k: Kit, mats: MaterialLibrary, L: number, H: number, ops: Opening[], spring: number): void {
  const A = mats.ashlar;
  let cur = -L / 2;
  for (const d of ops.filter((o) => o.kind === 'door')) {
    if (d.u - d.w / 2 > cur) k.boxB(A, d.u - d.w / 2 - cur, 0.5, 0.12, (cur + d.u - d.w / 2) / 2, 0, 0.05, { uvScale: 1.6 });
    cur = d.u + d.w / 2;
  }
  k.boxB(A, L / 2 - cur, 0.5, 0.12, (cur + L / 2) / 2, 0, 0.05, { uvScale: 1.6 });
  // Kranzgesims an der Kämpferlinie
  k.boxB(A, L, 0.18, 0.2, 0, spring - 0.2, 0.1, { uvScale: 1.4 });
  k.boxB(A, L, 0.08, 0.12, 0, spring - 0.3, 0.06, { uvScale: 1.4 });
  void H;
}

function windowAt(k: Kit, mats: MaterialLibrary, b2: B2Mats, def: InteriorDef, op: Opening, temple: boolean, rnd: () => number): void {
  const w = op.w;
  const h = op.y1 - op.y0;
  const cy = op.y0 + h / 2;
  if (temple) {
    const g = GEO.custom(`lancetPane${w}|${h}`, () => new THREE.ShapeGeometry(lancetShape(w, h), 10));
    k.geo(g, mats.daylightWindow, op.u, op.y0, -T * 0.55, 1, 1, 1, { uvScale: 0.8, cast: false });
    k.box(mats.ashlar, 0.06, h * 0.8, 0.08, op.u, op.y0 + h * 0.4, -T * 0.55, { uvScale: 1.2 });
    k.boxB(mats.ashlar, w + 0.3, 0.1, 0.32, op.u, op.y0 - 0.1, 0.06, { uvScale: 1.2 });
    const dir = new THREE.Vector3((rnd() - 0.5) * 0.2, -0.62, 0.78).normalize();
    k.geo(shaftGeo(w * 0.85, h * 0.6, dir, 7.0), b2.shaft, op.u, op.y0 + h * 0.4, -0.05, 1, 1, 1, { uv: 'keep', cast: false, recv: false });
    return;
  }
  const M = mats.timber;
  // Scheibe
  k.box(mats.daylightWindow, w, h, 0.03, op.u, cy, -T * 0.55, { uvScale: 0.7, cast: false });
  // Vorhänge nur in wohnlichen Räumen, Topfpflanze gelegentlich
  const curtain: Record<string, string> = { tavern: '#74302a', home: '#46607c', herbs: '#5c7450', hall: '#34406a', shop: '#8a6e44' };
  const plant = rnd() < 0.45 && def.ambient !== 'forge' ? 0.15 + rnd() * 0.7 : 0;
  dressedWindow(k, M, mats.vertexColorWood, b2, op.u, w, op.y0, h, T * 0.5, def.walls !== 'stone' ? (curtain[def.ambient] ?? null) : null, plant);
  // Lichtbahn
  const dir = new THREE.Vector3((rnd() - 0.5) * 0.35, -0.55, 0.83).normalize();
  k.geo(shaftGeo(w * 0.9, h * 0.85, dir, 3.4), b2.shaft, op.u, cy, -0.05, 1, 1, 1, { uv: 'keep', cast: false, recv: false });
}

// ───────────────────────────── Höhlenwände (Gruft) ─────────────────────────────

function rockPanel(k: Kit, mat: THREE.Material, u0: number, u1: number, y0: number, y1: number, seed: number, amp: number, taper: { l: boolean; r: boolean; b: boolean; t: boolean }): void {
  const w = u1 - u0;
  const h = y1 - y0;
  if (w < 0.05 || h < 0.05) return;
  const sx = Math.max(2, Math.round(w / 0.35));
  const sy = Math.max(2, Math.round(h / 0.35));
  const g = new THREE.PlaneGeometry(w, h, sx, sy);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (u0 + u1) / 2;
    const y = pos.getY(i) + (y0 + y1) / 2;
    const n = sharedNoise.noise2(x * 0.9 + seed * 17, y * 0.9 - seed * 7) * 0.6 + sharedNoise.noise2(x * 2.6 + seed, y * 2.6) * 0.4;
    let f = 1;
    const e = 0.35;
    if (taper.l) f = Math.min(f, (x - u0) / e);
    if (taper.r) f = Math.min(f, (u1 - x) / e);
    if (taper.b) f = Math.min(f, (y - y0) / e);
    if (taper.t) f = Math.min(f, (y1 - y) / e);
    f = Math.max(0, Math.min(1, f));
    pos.setZ(i, (0.5 + 0.5 * n) * amp * f + 0.02);
  }
  g.computeVertexNormals();
  k.geo(g, mat, (u0 + u1) / 2, (y0 + y1) / 2, 0, 1, 1, 1, { uvScale: 2.2 });
}

function caveWall(k: Kit, mats: MaterialLibrary, b2: B2Mats, L: number, H: number, ops: Opening[], ext: number, seed: number): void {
  // massiver Hintergrund + unregelmäßige Felsoberfläche
  wallPieces(k, b2.rock, L, H, ops, ext, false);
  let cur = -L / 2 - ext;
  for (const op of ops) {
    const a = op.u - op.w / 2;
    const b = op.u + op.w / 2;
    rockPanel(k, b2.rock, cur, a, 0, H, seed, 0.3, { l: false, r: true, b: false, t: false });
    if (op.y1 < H) rockPanel(k, b2.rock, a, b, op.y1, H, seed + 0.5, 0.25, { l: false, r: false, b: true, t: false });
    cur = b;
  }
  rockPanel(k, b2.rock, cur, L / 2 + ext, 0, H, seed + 0.3, 0.3, { l: ops.length > 0, r: false, b: false, t: false });
  // Sockel aus behauenen Blöcken (alte Grabkammer)
  let c2 = -L / 2 - ext;
  for (const op of ops.filter((o) => o.kind === 'door')) {
    if (op.u - op.w / 2 > c2) k.boxB(mats.stoneDark, op.u - op.w / 2 - c2, 0.45, 0.42, (c2 + op.u - op.w / 2) / 2, 0, 0.12, { uvScale: 1.5 });
    c2 = op.u + op.w / 2;
  }
  k.boxB(mats.stoneDark, L / 2 + ext - c2, 0.45, 0.42, (c2 + L / 2 + ext) / 2, 0, 0.12, { uvScale: 1.5 });
}

function caveCeiling(k: Kit, mats: MaterialLibrary, b2: B2Mats, W: number, D: number, H: number): void {
  k.boxB(b2.rock, W + 2 * T, 0.3, D + 2 * T, 0, H, 0, { uvScale: 2.2, cast: false });
  const g = new THREE.PlaneGeometry(W + 0.6, D + 0.6, Math.round(W / 0.4), Math.round(D / 0.4));
  g.rotateX(Math.PI / 2); // Normale nach unten
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const n = sharedNoise.noise2(x * 0.7 + 3, z * 0.7) * 0.6 + sharedNoise.noise2(x * 2.1, z * 2.1 + 5) * 0.4;
    // Gewölbt: Mitte höher, Ränder tiefer
    const edge = Math.max(Math.abs(x) / (W / 2), Math.abs(z) / (D / 2));
    pos.setY(i, -0.05 - (0.5 + 0.5 * n) * 0.32 - Math.pow(Math.min(1, edge), 4) * 0.35);
  }
  g.computeVertexNormals();
  k.geo(g, b2.rock, 0, H, 0, 1, 1, 1, { uvScale: 2.2, cast: false });
  // Wurzeln, die durch die Decke wachsen (mehrgliedrig, dünner werdend)
  const rnd = rngFor('crypt-roots');
  for (let i = 0; i < 7; i++) {
    let x = (rnd() - 0.5) * W * 0.85;
    let z = (rnd() - 0.5) * D * 0.85;
    let y = H - 0.2;
    let r = 0.014 + rnd() * 0.01;
    const segs = 2 + Math.floor(rnd() * 2);
    for (let j = 0; j < segs; j++) {
      const nx = x + (rnd() - 0.5) * 0.2;
      const nz = z + (rnd() - 0.5) * 0.2;
      const ny = y - 0.08 - rnd() * 0.14;
      k.rod(mats.vertexColorWood, x, y, z, nx, ny, nz, r, { seg: 4, color: '#8a7058' });
      x = nx;
      z = nz;
      y = ny;
      r *= 0.7;
    }
  }
}

// ───────────────────────────── Tempelgewölbe ─────────────────────────────

function vault(k: Kit, mats: MaterialLibrary, def: InteriorDef, W: number, D: number, spring: number, rise: number): void {
  const g = GEO.custom('vaultInv', () => {
    const c = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true, 0, Math.PI).toNonIndexed();
    const p = c.getAttribute('position') as THREE.BufferAttribute;
    const nrm = c.getAttribute('normal') as THREE.BufferAttribute;
    const uv = c.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 3) {
      for (const attr of [p, nrm, uv]) {
        const sz = attr.itemSize;
        for (let j = 0; j < sz; j++) {
          const a = attr.array[(i + 1) * sz + j];
          (attr.array as Float32Array)[(i + 1) * sz + j] = attr.array[(i + 2) * sz + j];
          (attr.array as Float32Array)[(i + 2) * sz + j] = a;
        }
      }
    }
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
    return c;
  });
  k.geo(g, mats.plaster('#e6ddcc'), 0, spring, 0, rise, D + 2 * T, W / 2, { rz: Math.PI / 2, ry: Math.PI / 2, uvScale: 2.5, cast: false });
  // Gurtbögen über den Pfeilern und an den Stirnseiten
  const ribZ = new Set<number>([-D / 2 + 0.15, D / 2 - 0.15]);
  for (const f of def.furniture) if (f.type === 'pillar') ribZ.add(f.pos[1]);
  const n = 18;
  for (const z of ribZ) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI;
      const a1 = ((i + 1) / n) * Math.PI;
      const p0 = [Math.cos(a0) * (W / 2 - 0.02), spring + Math.sin(a0) * (rise - 0.02)];
      const p1 = [Math.cos(a1) * (W / 2 - 0.02), spring + Math.sin(a1) * (rise - 0.02)];
      k.rod(mats.ashlar, p0[0], p0[1] - 0.12, z, p1[0], p1[1] - 0.12, z, 0.24, { d: 0.32, uvScale: 1.2 });
    }
  }
  // Scheitelrippe
  k.box(mats.ashlar, 0.22, 0.16, D, 0, spring + rise - 0.1, 0, { uvScale: 1.2 });
  // Schlusssteine
  for (const z of ribZ) k.cyl(b2mats(mats).gold, 0.14, 0.08, 0, spring + rise - 0.2, z, { seg: 10 });
}

// ───────────────────────────── Trennwände ─────────────────────────────

function partition(ctx: BuildContext, k: Kit, mats: MaterialLibrary, def: InteriorDef, p: NonNullable<InteriorDef['partitions']>[number], H: number): void {
  const [ax, az] = p.a;
  const [bx, bz] = p.b;
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.1) return;
  const rot = Math.atan2(-dz, dx);
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const pk = k.at(mx, 0, mz, rot);
  const t = 0.16;
  const mat = def.walls === 'plaster_timber' ? mats.plaster('#efe2c6') : def.walls === 'wood' ? mats.planks('#9a7a58') : mats.stoneWall;
  const ops: Opening[] = [];
  if (p.doorAt !== undefined) ops.push({ u: (p.doorAt - 0.5) * len, w: p.doorWidth ?? 1.0, y0: 0, y1: 2.15, kind: 'door' });
  let cur = -len / 2;
  const piece = (u0: number, u1: number, y0: number, y1: number, collide: boolean) => {
    if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
    pk.boxB(mat, u1 - u0, y1 - y0, t, (u0 + u1) / 2, y0, 0, { uvScale: 2.2 });
    if (collide) {
      const [x, z] = rotXZ(mx, mz, rot, (u0 + u1) / 2, 0);
      ctx.colliders.push(boxCol(x, z, (u1 - u0) / 2, t / 2 + 0.05, rot, y0, y1, 'wall'));
    }
  };
  for (const op of ops) {
    piece(cur, op.u - op.w / 2, 0, H, true);
    piece(op.u - op.w / 2, op.u + op.w / 2, op.y1, H, true);
    cur = op.u + op.w / 2;
  }
  piece(cur, len / 2, 0, H, true);
  if (def.walls === 'plaster_timber') {
    // Pfosten an den Wandenden (freie Enden zeigten sonst nackten Putz bis unter die Decke)
    for (const sx of [-1, 1]) pk.boxB(mats.timber, 0.14, H, t + 0.05, sx * (len / 2 - 0.05), 0, 0, { uvScale: 1.2 });
    for (const side of [1, -1]) {
      const sk = pk.at(0, 0, side * (t / 2), side > 0 ? 0 : Math.PI);
      timberFrame(sk, mats, b2mats(mats), len, H, ops.map((o) => ({ ...o, u: side > 0 ? o.u : -o.u })));
    }
  }
  for (const op of ops) {
    // Türrahmen, 1 cm vor der Laibung (bündig flimmerten Holz und Putz ineinander)
    for (const sx of [-1, 1]) pk.boxB(mats.timber, 0.13, op.y1, t + 0.06, op.u + sx * (op.w / 2 + 0.055), 0, 0, { uvScale: 1.2 });
    pk.boxB(mats.timber, op.w + 0.36, 0.17, t + 0.08, op.u, op.y1 - 0.01, 0, { uvScale: 1.2 });
    // offenes Türblatt (statisch)
    const dk = pk.at(op.u - op.w / 2 + 0.03, 0, -t / 2 - 0.02, 1.62);
    const lw = op.w - 0.06;
    const n = 5;
    for (let i = 0; i < n; i++) dk.boxB(mats.vertexColorWood, lw / n - 0.006, op.y1 - 0.06, 0.04, (lw * (i + 0.5)) / n, 0.02, -0.02, { color: shade('#8a6440', 0.92 + (i % 2) * 0.08) });
    for (const y of [0.3, op.y1 - 0.4]) {
      dk.boxB(mats.vertexColorWood, lw - 0.08, 0.1, 0.03, lw / 2, y - 0.03, -0.055, { color: '#6a4a30' });
      strapHinge(dk, b2mats(mats), lw * 0.75, 0, y, 0.004, 1);
    }
    ringPull(dk, b2mats(mats), 0.045, lw - 0.12, 1.02, 0.004);
  }
}

// ───────────────────────────── Eingangstür ─────────────────────────────

function entranceDoor(ctx: BuildContext, mats: MaterialLibrary, b2: B2Mats, hd: number, door: { w: number; h: number }, crypt: boolean): void {
  const k = new Kit(ctx.sink);
  const fk = k.at(0, 0, hd, Math.PI);
  if (!crypt) {
    for (const sx of [-1, 1]) fk.boxB(mats.timber, 0.16, door.h + 0.05, 0.22, sx * (door.w / 2 + 0.08), 0, 0.02, { uvScale: 1.2 });
    fk.boxB(mats.timber, door.w + 0.5, 0.2, 0.24, 0, door.h, 0.03, { uvScale: 1.2 });
    fk.boxB(mats.stoneDark, door.w + 0.1, 0.04, T + 0.1, 0, -0.02, -T / 2 + 0.05, { uvScale: 1.2 });
  } else {
    for (const sx of [-1, 1]) fk.boxB(mats.ashlar, 0.3, door.h + 0.1, 0.3, sx * (door.w / 2 + 0.15), 0, 0.05, { uvScale: 1.2 });
    fk.boxB(mats.ashlar, door.w + 0.9, 0.35, 0.34, 0, door.h, 0.05, { uvScale: 1.2 });
  }
  // Türblatt an Drehpunkt (Scharnier bei x = −w/2, öffnet nach innen = −Z)
  const sink = new GeometrySink();
  const lk = new Kit(sink);
  const lw = door.w - 0.04;
  const lh = door.h - 0.03;
  if (!crypt) {
    const n = 6;
    for (let i = 0; i < n; i++) lk.boxB(mats.vertexColorWood, lw / n - 0.006, lh, 0.05, (lw * (i + 0.5)) / n, 0.01, 0, { color: shade('#7a5434', 0.9 + (i % 3) * 0.06) });
    for (const y of [0.3, lh * 0.5, lh - 0.35]) lk.boxB(mats.vertexColorWood, lw - 0.1, 0.12, 0.04, lw / 2, y - 0.06, -0.045, { color: '#6a4428' });
    lk.rod(mats.vertexColorWood, 0.1, 0.32, -0.045, lw - 0.1, lh * 0.5 - 0.08, -0.045, 0.1, { d: 0.035, color: '#6a4428' });
    // Beschläge auf beiden Seiten: geschmiedete Langbänder, Ringgriff, Schlossblech
    for (const sz of [-1, 1]) {
      const sk = lk.at(lw / 2, 0, 0, sz > 0 ? 0 : Math.PI);
      for (const y of [0.3, lh - 0.35]) strapHinge(sk, b2, lw * 0.78, (-sz * lw) / 2, y, sz > 0 ? 0.03 : 0.068, sz as 1 | -1);
      ringPull(sk, b2, 0.055, sz * (lw / 2 - 0.15), 1.05, sz > 0 ? 0.028 : 0.03);
      sk.boxB(b2.metal, 0.08, 0.14, 0.01, sz * (lw / 2 - 0.15), 0.82, 0.03, { color: '#34332f' });
      sk.boxB(b2.unlit, 0.012, 0.035, 0.004, sz * (lw / 2 - 0.15), 0.86, 0.036, { color: '#0c0a08' });
    }
  } else {
    // Eisengitter
    const M = b2.metal;
    const c = '#2c2c30';
    lk.boxB(M, lw, 0.06, 0.06, lw / 2, 0.05, 0, { color: c });
    lk.boxB(M, lw, 0.06, 0.06, lw / 2, lh - 0.06, 0, { color: c });
    lk.boxB(M, lw, 0.05, 0.05, lw / 2, lh * 0.45, 0, { color: c });
    for (const x of [0.03, lw - 0.03]) lk.boxB(M, 0.06, lh, 0.06, x, 0, 0, { color: c });
    const bars = Math.round(lw / 0.13);
    for (let i = 1; i < bars; i++) {
      const x = (i * lw) / bars;
      lk.cylB(M, 0.016, lh, x, 0, 0, { seg: 5, color: c });
      lk.cone(M, 0.03, 0.1, x, lh + 0.05, 0, { seg: 4, color: c });
    }
    lk.part(GEO.torus(0.12, 4, 12), M, lw - 0.15, 1.1, 0.05, 0.07, 0.07, 0.07, { color: c });
  }
  const leaf = sink.build();
  const pivot = new THREE.Group();
  pivot.name = 'door.exit';
  pivot.position.set(-door.w / 2 + 0.02, 0, hd - 0.06);
  pivot.add(leaf);
  ctx.root.add(pivot);
  ctx.doors.exit = { pivot, openAngle: crypt ? 1.9 : 1.75 };
  ctx.handles['door.exit'] = pivot;
}

// ───────────────────────────── Collider-Bereinigung ─────────────────────────────

function insideCol(c: Collider, x: number, z: number, r: number): boolean {
  if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) <= c.r + r;
  const dx = x - c.x;
  const dz = z - c.z;
  const cs = Math.cos(c.rot);
  const sn = Math.sin(c.rot);
  const lx = dx * cs - dz * sn;
  const lz = dx * sn + dz * cs;
  return Math.abs(lx) <= c.hw + r && Math.abs(lz) <= c.hd + r;
}

function segBlocked(c: Collider, ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(2, Math.ceil(len / 0.08));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (insideCol(c, ax + (bx - ax) * t, az + (bz - az) * t, r)) return true;
  }
  return false;
}

/**
 * Entfernt Möbel-Collider (ohne ID), die Navigationsknoten (Sitz-/Schlafplätze …) einschließen oder
 * den einzigen Weg zu einem Knoten versperren. Wände und Truhen bleiben unangetastet.
 */
function pruneColliders(region: RegionDef, areaId: string, def: InteriorDef, colliders: Collider[]): void {
  const pts: [number, number][] = [];
  for (const n of region.navNodes) if (n.area === areaId) pts.push(n.pos);
  for (const s of region.spawns) if (s.area === areaId) pts.push(s.pos);
  for (const p of region.portals) {
    if (p.a.area === areaId) pts.push(p.a.pos);
    if (p.b.area === areaId) pts.push(p.b.pos);
  }
  if (!pts.length) pts.push([0, def.size[1] / 2 - 1]);
  const prunable = (c: Collider) => c.tag === 'furniture' && !c.id;
  // 1) Knoten in Möbeln
  for (let i = colliders.length - 1; i >= 0; i--) {
    const c = colliders[i];
    if (!prunable(c)) continue;
    if (pts.some(([x, z]) => insideCol(c, x, z, 0.28))) colliders.splice(i, 1);
  }
  // 2) Erreichbarkeit
  const R = 0.32;
  const MAX = 26;
  const start = region.portals.find((p) => p.b.area === areaId)?.b.pos ?? pts[0];
  const nodes: [number, number][] = [start, ...pts];
  for (let iter = 0; iter < 12; iter++) {
    const reach = new Set<number>([0]);
    const queue = [0];
    const blockers = (i: number, j: number) => colliders.filter((c) => segBlocked(c, nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], R));
    while (queue.length) {
      const i = queue.shift()!;
      for (let j = 0; j < nodes.length; j++) {
        if (reach.has(j)) continue;
        if (Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]) > MAX) continue;
        if (blockers(i, j).length === 0) {
          reach.add(j);
          queue.push(j);
        }
      }
    }
    if (reach.size === nodes.length) return;
    // Kandidaten bewerten
    let best: Collider[] | null = null;
    for (let j = 0; j < nodes.length; j++) {
      if (reach.has(j)) continue;
      for (const i of reach) {
        if (Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]) > MAX) continue;
        const bl = blockers(i, j);
        if (!bl.every(prunable)) continue;
        if (!best || bl.length < best.length) best = bl;
      }
    }
    if (!best || !best.length) return;
    for (const c of best) {
      const idx = colliders.indexOf(c);
      if (idx >= 0) colliders.splice(idx, 1);
    }
  }
}

