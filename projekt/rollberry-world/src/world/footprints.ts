import type { BuildingDef, InteriorDef, PropDef, RegionDef, SpecialDef, Vec2 } from '../data/types';
import type { Collider, ColliderBox, ColliderCircle } from '../engine/types';
import { buildingLocalToWorld } from '../data/world/geometry';
import { dungeonColliders } from './dungeon';

/**
 * Reine, angenäherte Collider aus den Weltdaten (ohne three.js).
 * Gedacht für Tests (Navigation) und als Rückfallebene, falls ein Builder keine Collider liefert.
 * Die echten Collider erzeugen die Builder in `src/engine/builders/` – diese hier sind bewusst einfach.
 *
 * Höhen: Ohne `groundAt` wird `terrain.baseHeight` (außen) bzw. 0 (innen) als Bodenhöhe angenommen.
 */
export interface FootprintOptions {
  /** Bodenhöhe des Außenbereichs (z. B. `hf.heightAt`) für y0/y1 */
  groundAt?: (x: number, z: number) => number;
}

type Extra = { id?: string; tag?: string; blocksView?: boolean };

function box(x: number, z: number, hw: number, hd: number, rot: number, y0: number, y1: number, extra?: Extra): ColliderBox {
  const c: ColliderBox = { kind: 'box', x, z, hw, hd, rot, y0, y1 };
  if (extra?.id !== undefined) c.id = extra.id;
  if (extra?.tag !== undefined) c.tag = extra.tag;
  if (extra?.blocksView !== undefined) c.blocksView = extra.blocksView;
  return c;
}

function circle(x: number, z: number, r: number, y0: number, y1: number, extra?: Extra): ColliderCircle {
  const c: ColliderCircle = { kind: 'circle', x, z, r, y0, y1 };
  if (extra?.id !== undefined) c.id = extra.id;
  if (extra?.tag !== undefined) c.tag = extra.tag;
  if (extra?.blocksView !== undefined) c.blocksView = extra.blocksView;
  return c;
}

/**
 * Dünne Box entlang der Strecke a→b (lokale X-Achse = Streckenrichtung).
 * extA/extB verlängern die Enden (z. B. um die halbe Dicke, damit Ecken geschlossen sind).
 */
export function segmentBox(a: Vec2, b: Vec2, thickness: number, y0: number, y1: number, extra?: Extra, extA = 0, extB = 0): ColliderBox | null {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return null;
  const ux = dx / len;
  const uz = dz / len;
  // verlängerte Endpunkte
  const ax = a[0] - ux * extA;
  const az = a[1] - uz * extA;
  const bx = b[0] + ux * extB;
  const bz = b[1] + uz * extB;
  // lokale +X → Welt (cos r, −sin r) = (ux, uz)  ⇒  r = atan2(−uz, ux)
  const rot = Math.atan2(-uz, ux);
  return box((ax + bx) / 2, (az + bz) / 2, (len + extA + extB) / 2, thickness / 2, rot, y0, y1, extra);
}

function polylineBoxes(points: readonly Vec2[], thickness: number, y0: number, y1: number, extra: Extra): ColliderBox[] {
  const out: ColliderBox[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const c = segmentBox(points[i], points[i + 1], thickness, y0, y1, extra, thickness / 2, thickness / 2);
    if (c) out.push(c);
  }
  return out;
}

function exteriorGround(region: RegionDef, opts?: FootprintOptions): (x: number, z: number) => number {
  if (opts?.groundAt) return opts.groundAt;
  const base = region.terrain.baseHeight;
  return () => base;
}

// ───────────────────────────── Gebäude ─────────────────────────────

/** Gebäudehöhe (Traufe + grob Dach) für den Sichtstrahl-Bereich */
function buildingHeight(b: BuildingDef): number {
  const roof = b.roof === 'none' ? 0 : b.roof === 'lean' ? 1.2 : 3;
  return b.floors * 3 + roof;
}

/** Ein ColliderBox pro Gebäude + je einer pro Anbau (tag 'building', id = Gebäude-ID). */
export function buildingColliders(region: RegionDef, opts?: FootprintOptions): Collider[] {
  const ground = exteriorGround(region, opts);
  const out: Collider[] = [];
  for (const b of region.buildings) {
    const g = ground(b.pos[0], b.pos[1]);
    out.push(box(b.pos[0], b.pos[1], b.size[0] / 2, b.size[1] / 2, b.rot, g - 2, g + buildingHeight(b), { id: b.id, tag: 'building' }));
    for (const a of b.annexes ?? []) {
      const [wx, wz] = buildingLocalToWorld(b, a.pos[0], a.pos[1]);
      out.push(box(wx, wz, a.size[0] / 2, a.size[1] / 2, b.rot, g - 2, g + a.height + 0.8, { id: b.id, tag: 'building' }));
    }
  }
  return out;
}

// ───────────────────────────── Requisiten (außen) ─────────────────────────────

type Shape =
  | { k: 'box'; w: number; d: number; h: number; tag?: string; view?: boolean }
  | { k: 'circle'; r: number; h: number; tag?: string; view?: boolean };

const B = (w: number, d: number, h: number, tag = 'prop', view?: boolean): Shape => ({ k: 'box', w, d, h, tag, view });
const C = (r: number, h: number, tag = 'prop', view?: boolean): Shape => ({ k: 'circle', r, h, tag, view });

/** Angenäherte Grundflächen der Außen-Requisiten (vor `scale`). null = kein Collider. */
const PROP_SHAPES: Record<string, Shape | null> = {
  fountain: C(2.6, 1.6),
  market_stall: B(2.8, 1.2, 2.6),
  notice_board: B(1.7, 0.3, 2.2),
  lamp_post: C(0.15, 3.2),
  bench: B(1.5, 0.45, 0.5, 'prop', false),
  barrel: C(0.35, 1.0),
  barrel_stack: B(1.8, 1.1, 1.6),
  crate: B(0.8, 0.8, 0.8),
  cart: B(1.5, 2.8, 1.4),
  cart_broken: B(1.5, 2.8, 1.2),
  wood_pile: B(2.2, 0.9, 1.1),
  anvil_outdoor: C(0.4, 0.9),
  scrap_pile: C(0.8, 0.8, 'prop', false),
  hay_bale: C(0.6, 0.9),
  trough: B(1.8, 0.6, 0.6, 'prop', false),
  well: C(1.1, 2.8),
  beehive: C(0.35, 1.0),
  chicken_coop: B(1.8, 1.3, 1.6),
  scarecrow: C(0.2, 2.0),
  boat: B(1.2, 3.4, 0.8, 'prop', false),
  fish_rack: B(2.2, 0.4, 1.8),
  gravestone: B(0.6, 0.25, 1.0, 'prop', false),
  flower_bed: null, // niedrige Zierbeete: begehbar (sonst blockiert das Beet bei (−19, −16.3) die Gasse nw.1→nw.2)
  signpost: C(0.15, 2.4),
  wayside_shrine: B(1.0, 0.8, 2.0),
  apple_tree: C(0.35, 6, 'tree'),
  linden_tree: C(1.4, 9, 'tree'),
  camp_tent: B(2.4, 2.6, 1.85),
  bedroll: null,
  log_seat: null, // Sitzklotz am Lagerfeuer: darauf sitzt eine Figur (Navigationsknoten liegt genau darauf)
  standing_stone: C(0.6, 3.0, 'rock'),
  altar_stone: B(1.6, 1.0, 1.0, 'rock'),
  mill_sacks: C(0.7, 0.8, 'prop', false),
  rock_big: C(1.6, 2.2, 'rock'),
  campfire_old: null,
  castle_backdrop: null,
  mountains_backdrop: null,
  ruin_tower: C(2.8, 6, 'wall'),
  ruin_arch: null, // eigene Behandlung (zwei Pfeiler)
  ruin_pillar: C(0.5, 3.5, 'wall'),
  rubble: C(0.8, 0.7, 'rock', false),
  ruin_floor: null,
  ruin_seal: null,
  brazier_old: C(0.35, 1.1),
  ivy: null,
  magic_wisps: null,
  brambles: B(3.0, 1.2, 1.6, 'prop'),
  // lineare Objekte → eigene Behandlung
  stone_wall: null,
  fence: null,
  hedge: null,
  ruin_wall: null,
  laundry_line: null,
  // D&D-Orte (Wolfsbau, Goblinlager, Silberstollen)
  wolf_den: C(3.3, 3.8, 'rock'),
  trampled_ground: null,
  bone_pile: null,
  paw_prints: null,
  log_fallen: B(0.7, 4.2, 0.7, 'prop', false),
  campfire_lit: C(0.75, 0.6, 'prop', false),
  goblin_tent: C(1.55, 2.3),
  palisade: null, // Polylinie → eigene Behandlung
  weapon_rack_crude: B(1.6, 0.5, 1.6),
  skull_totem: C(0.25, 2.3),
  sleeping_furs: null,
  mine_entrance: null, // eigene Behandlung (Felsflanken, Stollen, Torlinie)
  mine_rails: null,
  mine_cart_out: B(1.0, 1.6, 1.2),
  spoil_heap: C(2.6, 2.3, 'rock', false),
};

/**
 * Kollisionskörper des Stollenmundlochs in lokalen Koordinaten (lokal +Z = hinaus zum Pfad, Tor bei z = 0):
 * zwei Felsflanken, der Fels über und hinter dem Stollen sowie die Torlinie (id = Portal-Tor, wird beim
 * Aufschließen NICHT entfernt – der Stollen selbst ist nur über das Portal erreichbar).
 * Gemeinsam genutzt von `propColliders` (Navigation/Tests) und dem Builder.
 */
export const MINE_ENTRANCE_BOXES: { x: number; z: number; hw: number; hd: number; h: number; tag: string; id?: string }[] = [
  { x: -4.3, z: -1.7, hw: 2.7, hd: 2.4, h: 5.5, tag: 'rock' },
  { x: 4.5, z: -1.5, hw: 2.9, hd: 2.4, h: 5.0, tag: 'rock' },
  { x: 0, z: -3.6, hw: 1.7, hd: 1.8, h: 6.0, tag: 'rock' },
  { x: 0, z: -0.25, hw: 1.45, hd: 0.2, h: 3.0, tag: 'wall', id: 'mine.entrance.gate' },
];

function shapeCollider(s: Shape, x: number, z: number, rot: number, scale: number, g: number, extra: Extra): Collider {
  const e: Extra = { tag: s.tag, ...extra };
  if (s.view === false) e.blocksView = false;
  if (s.k === 'box') return box(x, z, (s.w * scale) / 2, (s.d * scale) / 2, rot, g - 0.5, g + s.h * scale, e);
  return circle(x, z, s.r * scale, g - 0.5, g + s.h * scale, e);
}

/** Angenäherte Collider aller Außen-Requisiten (`region.props`). */
export function propColliders(region: RegionDef, opts?: FootprintOptions): Collider[] {
  const ground = exteriorGround(region, opts);
  const out: Collider[] = [];
  for (const p of region.props) out.push(...propToColliders(p, ground));
  return out;
}

function propToColliders(p: PropDef, ground: (x: number, z: number) => number): Collider[] {
  const scale = p.scale ?? 1;
  const rot = p.rot ?? 0;
  const g = ground(p.pos[0], p.pos[1]);
  const extra: Extra = p.id !== undefined ? { id: p.id } : {};
  switch (p.type) {
    case 'fence':
      return p.points ? polylineBoxes(p.points, 0.14, g - 0.5, g + 1.1, { ...extra, tag: 'fence', blocksView: false }) : [];
    case 'stone_wall':
      return p.points ? polylineBoxes(p.points, 0.5, g - 0.5, g + 1.2 * scale, { ...extra, tag: 'wall', blocksView: false }) : [];
    case 'hedge':
      return p.points ? polylineBoxes(p.points, 0.9, g - 0.5, g + 1.6 * scale, { ...extra, tag: 'prop' }) : [];
    case 'ruin_wall': {
      if (!p.points) return [];
      const h = p.scale ?? 3;
      const pg = ground(p.points[0][0], p.points[0][1]);
      return polylineBoxes(p.points, 0.9, pg - 0.5, pg + h, { ...extra, tag: 'wall', blocksView: h > 1.5 });
    }
    case 'palisade':
      return p.points ? polylineBoxes(p.points, 0.4, g - 0.5, g + 2.0, { ...extra, tag: 'fence', blocksView: false }) : [];
    case 'mine_entrance': {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      return MINE_ENTRANCE_BOXES.map((b) =>
        box(p.pos[0] + b.x * c + b.z * s, p.pos[1] - b.x * s + b.z * c, b.hw, b.hd, rot, g - 1, g + b.h, { tag: b.tag, id: b.id ?? extra.id }),
      );
    }
    case 'ruin_arch': {
      // Zwei Pfeiler links/rechts (lokal X = ±2.1), der Durchgang bleibt frei
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const off = 2.1 * scale;
      return [
        circle(p.pos[0] + c * off, p.pos[1] - s * off, 0.45 * scale, g - 0.5, g + 4.5 * scale, { ...extra, tag: 'wall' }),
        circle(p.pos[0] - c * off, p.pos[1] + s * off, 0.45 * scale, g - 0.5, g + 4.5 * scale, { ...extra, tag: 'wall' }),
      ];
    }
    case 'laundry_line': {
      // zwei dünne Pfosten an den Enden (lokal X = ±2)
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const off = 2 * scale;
      return [
        circle(p.pos[0] + c * off, p.pos[1] - s * off, 0.08, g - 0.5, g + 2, { ...extra, tag: 'prop', blocksView: false }),
        circle(p.pos[0] - c * off, p.pos[1] + s * off, 0.08, g - 0.5, g + 2, { ...extra, tag: 'prop', blocksView: false }),
      ];
    }
    default: {
      const shape = PROP_SHAPES[p.type];
      if (!shape) return [];
      return [shapeCollider(shape, p.pos[0], p.pos[1], rot, scale, g, extra)];
    }
  }
}

/** Brüstungen der Steinbrücke(n) aus `terrain.decks` (Holzstege ohne Geländer). */
export function deckColliders(region: RegionDef, opts?: FootprintOptions): Collider[] {
  const ground = exteriorGround(region, opts);
  const out: Collider[] = [];
  for (const d of region.terrain.decks) {
    if (d.kind !== 'stone_bridge') continue;
    const dx = d.b[0] - d.a[0];
    const dz = d.b[1] - d.a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    // Normale (links/rechts der Fahrbahn)
    const nx = -dz / len;
    const nz = dx / len;
    const t = 0.3;
    const off = d.width / 2 + t / 2;
    const g = Math.max(ground(d.a[0], d.a[1]), ground(d.b[0], d.b[1]));
    for (const sgn of [1, -1]) {
      const a: Vec2 = [d.a[0] + nx * off * sgn, d.a[1] + nz * off * sgn];
      const b: Vec2 = [d.b[0] + nx * off * sgn, d.b[1] + nz * off * sgn];
      const c = segmentBox(a, b, t, g - 4, g + d.lift + d.hump + 1.1, { id: d.id, tag: 'wall', blocksView: false });
      if (c) out.push(c);
    }
  }
  return out;
}

// ───────────────────────────── Weltobjekte (Truhen, Lesbares, Sonderobjekte) ─────────────────────────────

const CHEST_SHAPES: Record<string, Shape> = {
  chest: B(0.9, 0.55, 0.7),
  crate: B(0.8, 0.8, 0.8),
  barrel: C(0.35, 1.0),
  sarcophagus: B(1.0, 2.2, 1.0),
};

/** Truhen, Lesbares mit eigenem Modell und Sonderobjekte (Runensteine, Podest) eines Bereichs. */
export function worldObjectColliders(region: RegionDef, areaId: string, opts?: FootprintOptions): Collider[] {
  const area = region.areas.find((a) => a.id === areaId);
  const exterior = area?.kind === 'exterior';
  const ground = exterior ? exteriorGround(region, opts) : () => 0;
  const out: Collider[] = [];
  for (const c of region.chests) {
    if (c.area !== areaId) continue;
    const g = ground(c.pos[0], c.pos[1]) + (c.y ?? 0);
    out.push(shapeCollider(CHEST_SHAPES[c.model ?? 'chest'] ?? CHEST_SHAPES.chest, c.pos[0], c.pos[1], c.rot, 1, g, { id: c.id, tag: 'prop' }));
  }
  for (const r of region.readables) {
    if (r.area !== areaId || r.modelless) continue;
    if ((r.y ?? 0) > 0.3) continue; // liegt auf Möbeln / hängt an der Wand
    const g = ground(r.pos[0], r.pos[1]);
    if (r.kind === 'tablet') out.push(box(r.pos[0], r.pos[1], 0.45, 0.18, r.rot, g - 0.5, g + 1.3, { id: r.id, tag: 'prop' }));
    else if (r.kind === 'sign' || r.kind === 'board') out.push(circle(r.pos[0], r.pos[1], 0.15, g - 0.5, g + 2.2, { id: r.id, tag: 'prop' }));
  }
  for (const s of region.specials) {
    if (s.area !== areaId) continue;
    const g = ground(s.pos[0], s.pos[1]);
    if (s.kind === 'rune_stone') out.push(circle(s.pos[0], s.pos[1], 0.5, g - 0.5, g + 2.0, { id: s.id, tag: 'rock' }));
    else if (s.kind === 'pedestal') out.push(circle(s.pos[0], s.pos[1], 0.4, g - 0.5, g + 1.1, { id: s.id, tag: 'furniture' }));
    else out.push(...specialStaticColliders(s, g, exterior ? 'prop' : 'furniture'));
  }
  return out;
}

/** Halbe Kantenlänge des Käfigs (Sonderobjekt kind 'cage') */
export const CAGE_HALF = 0.95;

/**
 * Feste (nicht schaltbare) Kollider der D&D-Sonderobjekte: Käfiggitter (drei Seiten; die Tür an lokal +Z hat
 * als schaltbarer Kollider die ID des Sonderobjekts und fehlt hier), Karrenwrack, Reviermarke am Wolfspfad.
 * Felsbrocken und Mauer (Proben mit `hideAfterSuccess`) sind schaltbar und fehlen hier ebenfalls.
 */
export function specialStaticColliders(s: SpecialDef, g: number, tag: string): Collider[] {
  const rot = s.rot ?? 0;
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  const at = (lx: number, lz: number): Vec2 => [s.pos[0] + lx * c + lz * sn, s.pos[1] - lx * sn + lz * c];
  const id = `${s.id}.fixed`;
  if (s.kind === 'cage') {
    const h = CAGE_HALF;
    const t = 0.08;
    const out: Collider[] = [];
    for (const [lx, lz, hw, hd] of [[0, -h, h, t], [-h, 0, t, h], [h, 0, t, h]] as const) {
      const [x, z] = at(lx, lz);
      out.push(box(x, z, hw + t, hd + t, rot, g - 0.2, g + 2.2, { id, tag, blocksView: false }));
    }
    return out;
  }
  if (s.kind === 'check' && s.model === 'cart_wreck') {
    const [x, z] = at(0, 0);
    return [box(x, z, 0.95, 1.5, rot, g - 0.5, g + 1.3, { id, tag })];
  }
  if (s.kind === 'check' && s.model === 'salt_wagon') {
    const [x, z] = at(0, 0);
    return [box(x, z, 0.95, 1.6, rot, g - 0.5, g + 1.6, { id, tag })];
  }
  if (s.kind === 'check' && s.model === 'stone_circle') {
    // Mittelstein und die acht Steine des Kreises (siehe builders/dndObjects.ts)
    const out = [circle(...at(0, 0), 0.6, g - 0.5, g + 1.2, { id, tag, blocksView: false })];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      out.push(circle(...at(Math.cos(a) * 4.6, Math.sin(a) * 4.6), 0.42, g - 0.5, g + 2.2, { id: `${id}.s${i}`, tag }));
    }
    return out;
  }
  if (s.kind === 'check' && s.model === 'charcoal_kiln') {
    const [x, z] = at(0, 0);
    return [circle(x, z, 1.45, g - 0.5, g + 1.6, { id, tag, blocksView: false })];
  }
  if (s.kind === 'check' && s.model === 'star_heart') {
    const [x, z] = at(0, 0);
    // blockiert den Weg, aber nicht die Sicht auf den Interaktionspunkt in der Mitte
    return [circle(x, z, 0.6, g - 0.5, g + 1.6, { id, tag, blocksView: false })];
  }
  if (s.kind === 'check' && s.model === 'air_shaft') {
    // Rahmen des Wetterschachts: niemand läuft über das Loch; die Sicht auf die Mitte bleibt frei. Eigene Kennung,
    // damit der Rahmen auch nach dem Abdecken (hideAfterSuccess schaltet die Kollision der Aktion ab) bestehen bleibt.
    const [x, z] = at(0, 0);
    return [box(x, z, 0.62, 0.56, rot, g - 0.5, g + 0.7, { id: `${id}.frame`, tag, blocksView: false })];
  }
  if (s.kind === 'check' && s.model === 'shaft_stake') {
    const [x, z] = at(0, 0);
    return [circle(x, z, 0.14, g - 0.5, g + 0.7, { id: `${id}.stake`, tag, blocksView: false })];
  }
  if (s.kind === 'check' && s.model === 'den') {
    const [x, z] = at(0.9, -0.3);
    return [circle(x, z, 0.45, g - 0.5, g + 1.0, { id, tag })];
  }
  return [];
}

// ───────────────────────────── Innenräume ─────────────────────────────

/** Wandstärke der Außenwände (nach außen) */
const WALL_T = 0.5;
/** Breite der Eingangstür (Südwand, x = 0) */
export const INTERIOR_DOOR_WIDTH = 1.4;
const PARTITION_T = 0.2;
const PARTITION_DOOR = 1.2;

/**
 * Angenäherte Grundflächen der Möbel (volle Breite lokal X × Tiefe lokal Z bzw. Radius, vor `scale`).
 * Stühle, Hocker, Bänke, Kirchenbänke, Kleinkram und Wand-/Deckenschmuck: kein Collider (Wege bleiben frei).
 */
const FURNITURE_SHAPES: Record<string, Shape | null> = {
  table: B(1.6, 0.85, 0.8, 'furniture'),
  table_round: C(0.5, 0.8, 'furniture'),
  table_small: B(0.6, 0.6, 0.75, 'furniture'),
  desk: B(1.4, 0.7, 0.8, 'furniture'),
  counter: B(2.2, 0.6, 1.0, 'furniture'),
  bar_counter: B(3.0, 0.7, 1.1, 'furniture'),
  mortar_table: B(1.0, 0.6, 0.8, 'furniture'),
  workbench: B(1.8, 0.7, 0.9, 'furniture'),
  loom: B(1.75, 1.95, 1.65, 'furniture'),
  bed: B(1.0, 2.0, 0.6, 'furniture'),
  bed_double: B(1.6, 2.0, 0.6, 'furniture'),
  shelf: B(1.2, 0.4, 1.8, 'furniture'),
  bookshelf: B(1.2, 0.45, 2.0, 'furniture'),
  goods_shelf: B(1.8, 0.5, 2.0, 'furniture'),
  jar_shelf: B(1.4, 0.4, 1.8, 'furniture'),
  bottle_shelf: B(2.0, 0.4, 2.0, 'furniture'),
  keg_rack: B(1.6, 0.8, 1.4, 'furniture'),
  wardrobe: B(1.2, 0.6, 2.0, 'furniture'),
  cupboard: B(1.2, 0.5, 1.8, 'furniture'),
  chest_decor: B(0.9, 0.55, 0.6, 'furniture'),
  fireplace: B(1.8, 0.8, 2.2, 'furniture'),
  forge: B(1.6, 1.2, 1.2, 'furniture'),
  bellows: B(0.8, 0.6, 0.8, 'furniture'),
  anvil: C(0.4, 0.8, 'furniture'),
  quench_tub: C(0.45, 0.6, 'furniture'),
  weapon_rack: B(1.4, 0.4, 1.6, 'furniture'),
  armor_stand: C(0.35, 1.8, 'furniture'),
  grindstone: C(0.45, 1.0, 'furniture'),
  cauldron: C(0.5, 0.9, 'furniture'),
  spinning_wheel: C(0.45, 1.0, 'furniture'),
  barrel: C(0.35, 1.0, 'furniture'),
  crate: B(0.8, 0.8, 0.8, 'furniture'),
  altar: B(1.8, 0.9, 1.0, 'furniture'),
  statue_goddess: C(0.6, 2.6, 'furniture'),
  pillar: C(0.35, 99, 'wall'),
  pillar_square: B(0.7, 0.7, 99, 'wall'),
  pedestal: C(0.35, 1.1, 'furniture'),
  stone_coffin: B(1.0, 2.2, 0.9, 'furniture'),
  stairs: B(1.0, 2.0, 2.6, 'furniture'),
  ladder: B(0.6, 0.3, 3.0, 'furniture', false),
  lectern: B(0.6, 0.5, 1.2, 'furniture'),
  brazier: C(0.3, 1.0, 'furniture'),
  urn: C(0.25, 0.7, 'furniture', false),
  rubble: C(0.6, 0.5, 'furniture', false),
  plant_pot: C(0.25, 0.8, 'furniture', false),
  // ohne Collider
  // stairs_up = Ausgangstreppe (Gruft) direkt an der Tür – muss begehbar bleiben
  stairs_up: null, chair: null, stool: null, bench: null, pew: null, sack: null, basket: null, platform_step: null,
  cooking_pot: null, tool_wall: null, herb_rack: null, candelabra: null, candle: null, candle_stand: null,
  banner: null, stained_window: null, rug: null, papers: null, map_wall: null, door_back: null,
  lantern_hanging: null, antlers: null, mug_set: null, plates: null, scales: null, hanging_goods: null,
  bread_basket: null, bones: null, cobweb: null, rune_glow: null,
  // Silberstollen (Dungeon-Dekor)
  mine_cart: B(1.0, 1.5, 1.1, 'furniture'),
  throne: B(1.4, 1.1, 2.2, 'furniture'),
  loot_pile: C(0.75, 0.7, 'furniture', false),
  goblin_banner: C(0.15, 2.6, 'furniture'),
  goblin_totem: C(0.25, 2.0, 'furniture'),
  dwarf_statue: C(0.55, 2.6, 'furniture'),
  dead_miner: null, web_cocoon: null, pickaxe: null, lantern_broken: null, sleeping_fur: null, chains: null, bucket: null,
};

/**
 * Wände (Innenkante = Raumgrenze, Stärke nach außen) mit Türöffnung in der Südwand bei x = 0,
 * Trennwände mit Durchgang (`doorAt`), größere Möbel als Boxen/Kreise.
 */
export function interiorColliders(interior: InteriorDef): Collider[] {
  if (interior.dungeon) return [...dungeonColliders(interior), ...furnitureColliders(interior)];
  const out: Collider[] = [];
  const W = interior.size[0] / 2;
  const D = interior.size[1] / 2;
  const H = interior.height;
  const T = WALL_T;
  const wall: Extra = { tag: 'wall' };
  // Nord, Ost, West
  out.push(box(0, -D - T / 2, W + T, T / 2, 0, -0.5, H + 0.5, wall));
  out.push(box(W + T / 2, 0, T / 2, D + T, 0, -0.5, H + 0.5, wall));
  out.push(box(-W - T / 2, 0, T / 2, D + T, 0, -0.5, H + 0.5, wall));
  // Süd mit Tür
  const g = INTERIOR_DOOR_WIDTH / 2;
  const segW = (W + T - g) / 2;
  if (segW > 0) {
    out.push(box(-(g + segW), D + T / 2, segW, T / 2, 0, -0.5, H + 0.5, wall));
    out.push(box(g + segW, D + T / 2, segW, T / 2, 0, -0.5, H + 0.5, wall));
  }
  // Trennwände
  for (const p of interior.partitions ?? []) {
    const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    if (len < 1e-6) continue;
    if (p.doorAt === undefined) {
      const c = segmentBox(p.a, p.b, PARTITION_T, -0.5, H + 0.5, wall, PARTITION_T / 2, PARTITION_T / 2);
      if (c) out.push(c);
      continue;
    }
    const dw = p.doorWidth ?? PARTITION_DOOR;
    const ux = (p.b[0] - p.a[0]) / len;
    const uz = (p.b[1] - p.a[1]) / len;
    const s0 = Math.max(0, p.doorAt * len - dw / 2);
    const s1 = Math.min(len, p.doorAt * len + dw / 2);
    if (s0 > 1e-3) {
      const c = segmentBox(p.a, [p.a[0] + ux * s0, p.a[1] + uz * s0], PARTITION_T, -0.5, H + 0.5, wall, PARTITION_T / 2, 0);
      if (c) out.push(c);
    }
    if (len - s1 > 1e-3) {
      const c = segmentBox([p.a[0] + ux * s1, p.a[1] + uz * s1], p.b, PARTITION_T, -0.5, H + 0.5, wall, 0, PARTITION_T / 2);
      if (c) out.push(c);
    }
  }
  out.push(...furnitureColliders(interior));
  return out;
}

/** Angenäherte Möbel-Kollider eines Innenraums (auch Dungeon-Dekor) */
export function furnitureColliders(interior: InteriorDef): Collider[] {
  const out: Collider[] = [];
  const H = interior.height;
  for (const f of interior.furniture) {
    if ((f.y ?? 0) > 0.3) continue; // auf Tischen, an Wänden, unter der Decke
    const shape = FURNITURE_SHAPES[f.type];
    if (!shape) continue;
    const s: Shape = shape.h === 99 ? { ...shape, h: H } : shape;
    out.push(shapeCollider(s, f.pos[0], f.pos[1], f.rot ?? 0, f.scale ?? 1, 0, {}));
  }
  return out;
}

/**
 * Alle angenäherten Collider eines Bereichs:
 * außen = Gebäude + Requisiten + Brückenbrüstungen + Weltobjekte; innen = Raum + Weltobjekte.
 */
export function areaColliders(region: RegionDef, areaId: string, opts?: FootprintOptions): Collider[] {
  const area = region.areas.find((a) => a.id === areaId);
  if (!area) return [];
  if (area.kind === 'exterior') {
    return [
      ...buildingColliders(region, opts),
      ...propColliders(region, opts),
      ...deckColliders(region, opts),
      ...worldObjectColliders(region, areaId, opts),
    ];
  }
  if (!area.interior) return [];
  return [...interiorColliders(area.interior), ...worldObjectColliders(region, areaId, opts)];
}
