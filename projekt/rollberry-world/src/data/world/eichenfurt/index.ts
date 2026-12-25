import type { AreaDef, NavNodeDef, PortalDef, RegionDef, SpawnDef } from '../../types';
import { buildingLocalToWorld, doorPoint } from '../geometry';
import { ENCOUNTERS, TRAPS } from './encounters';
import {
  BUILDINGS,
  CHESTS,
  EXTERIOR,
  EXTERIOR_NAV,
  HERDS,
  LOCATIONS,
  AIR_SHAFT,
  MINE_GATE_ROT,
  OFFSTAGE_HOMES,
  PICKUPS,
  PROPS,
  READABLES,
  SPECIALS,
  START_SPAWN,
  TERRAIN,
  mineFront,
} from './exterior';
import { MINE, MINE_AREA, MINE_CHESTS, MINE_LOCATIONS, MINE_NAV, MINE_PICKUPS, MINE_PORTAL_INSIDE, MINE_SHAFT_INSIDE, MINE_SPAWNS, MINE_SPECIALS } from './mine';
import {
  FAINT_SPAWN,
  INTERIORS,
  INTERIOR_BEDS,
  INTERIOR_CHESTS,
  INTERIOR_NAV,
  INTERIOR_OFFSTAGE,
  INTERIOR_PICKUPS,
  INTERIOR_READABLES,
  INTERIOR_SPECIALS,
  TAVERN_BED_SPAWN,
  UPPER_STAIRWELLS,
} from './interiors';
import { stairsDims, toWorld } from '../../../world/walk';

export const OFFSTAGE_AREA = 'offstage';

const areas: AreaDef[] = [
  { id: EXTERIOR, name: 'Tal von Eichenfurt', kind: 'exterior' },
  ...[...INTERIORS, MINE].map((i): AreaDef => ({ id: `eichenfurt.${i.id}`, name: i.name, kind: 'interior', interior: i })),
];

const portals: PortalDef[] = [];
const spawns: SpawnDef[] = [START_SPAWN, FAINT_SPAWN, TAVERN_BED_SPAWN, ...MINE_SPAWNS];
const navNodes: NavNodeDef[] = [...EXTERIOR_NAV, ...INTERIOR_NAV, ...MINE_NAV];
const navLinks: [string, string][] = [];

// Türen begehbarer Gebäude → Portale, Spawns und Navigationsknoten
for (const b of BUILDINGS) {
  const out = doorPoint(b, 1.0);
  navNodes.push({ id: `door.${b.id}.out`, area: EXTERIOR, pos: out, yaw: b.rot });
  if (!b.door.interior) continue;
  const interior = INTERIORS.find((i) => i.id === b.door.interior);
  if (!interior) throw new Error(`Innenraum ${b.door.interior} fehlt`);
  const inArea = `eichenfurt.${interior.id}`;
  const d = interior.size[1];
  const outSpawn = doorPoint(b, 1.8);
  spawns.push({ id: `spawn.${interior.id}.out`, area: EXTERIOR, pos: outSpawn, yaw: b.rot });
  spawns.push({ id: `spawn.${interior.id}.in`, area: inArea, pos: [0, d / 2 - 1.3], yaw: Math.PI });
  portals.push({
    id: `portal.${interior.id}`,
    label: interior.name,
    a: { area: EXTERIOR, pos: doorPoint(b, 0.15), yaw: b.rot, spawn: `spawn.${interior.id}.out` },
    b: { area: inArea, pos: [0, d / 2 - 0.15], yaw: 0, spawn: `spawn.${interior.id}.in` },
  });
  navNodes.push({ id: `door.${interior.id}.in`, area: inArea, pos: [0, d / 2 - 0.9], yaw: Math.PI });
  navLinks.push([`door.${b.id}.out`, `door.${interior.id}.in`]);
}

// Gruft unter der Alten Warte (Zugang über das Siegel)
{
  const crypt = INTERIORS.find((i) => i.id === 'crypt')!;
  spawns.push({ id: 'spawn.crypt.out', area: EXTERIOR, pos: [128, -138.2], yaw: 0 });
  spawns.push({ id: 'spawn.crypt.in', area: 'eichenfurt.crypt', pos: [0, crypt.size[1] / 2 - 1.8], yaw: Math.PI });
  portals.push({
    id: 'portal.crypt',
    label: 'Gruft der Alten Warte',
    a: { area: EXTERIOR, pos: [128, -141], yaw: 0, spawn: 'spawn.crypt.out' },
    b: { area: 'eichenfurt.crypt', pos: [0, crypt.size[1] / 2 - 0.4], yaw: 0, spawn: 'spawn.crypt.in' },
    requiresFlag: 'ruin.seal_open',
    lockedText: 'Eine schwere Steinplatte mit drei eingelassenen Runen versiegelt den Boden. Sie rührt sich keinen Fingerbreit.',
    walk: {
      // außen: in die geöffnete Siegelöffnung hinabsteigen
      a: { pos: [128, -141], hw: 0.85, hd: 0.85, rot: 0 },
      // innen: die Treppe zum Ausgang hinaufgehen (ab der dritten Stufe, vor dem Türsturz)
      b: { pos: cryptStairsCenter(crypt), hw: 0.7, hd: 1.9, rot: Math.PI, minY: 0.5 },
    },
  });
}

/** Mitte der Ausgangstreppe der Gruft (stairs_up: 12 Stufen à 0,32 m, steigt von lokal +0,75 nach −Z) */
function cryptStairsCenter(crypt: (typeof INTERIORS)[number]): [number, number] {
  const f = crypt.furniture.find((x) => x.type === 'stairs_up')!;
  return toWorld(f.pos[0], f.pos[1], f.rot ?? 0, 0, 0.75 - (12 * 0.32) / 2);
}

// Treppen ins Obergeschoss: Hinaufgehen genügt (begehbarer Übergang), E an der Treppe geht ebenso
function stairsLink(id: string, label: string, lowerId: string, upper: { interior: string; pos: [number, number]; rot: number }): void {
  const lowerDef = INTERIORS.find((i) => i.id === lowerId)!;
  const f = lowerDef.furniture.find((x) => x.type === 'stairs');
  if (!f) throw new Error(`Treppe in ${lowerId} fehlt`);
  const lower = { interior: lowerId, pos: f.pos, rot: f.rot ?? 0 };
  const st = stairsDims(lowerDef.height);
  const z0 = -st.len / 2;
  const L = (lx: number, lz: number) => toWorld(lower.pos[0], lower.pos[1], lower.rot, lx, lz);
  const U = (lx: number, lz: number) => toWorld(upper.pos[0], upper.pos[1], upper.rot, lx, lz);
  const lowerArea = `eichenfurt.${lower.interior}`;
  const upperArea = `eichenfurt.${upper.interior}`;
  // Ankunft unten: auf der dritten Stufe, Blick die Treppe hinab
  spawns.push({ id: `spawn.${id}.down`, area: lowerArea, pos: L(0, z0 + 2.5 * st.run), yaw: lower.rot + Math.PI });
  // Ankunft oben: neben dem Schacht, Blick vom Schacht weg
  spawns.push({ id: `spawn.${id}.up`, area: upperArea, pos: U(0, STAIRWELL_HALF + 0.85), yaw: upper.rot });
  portals.push({
    id: `portal.${id}`,
    label,
    stairs: true,
    a: { area: lowerArea, pos: L(0, z0 - 0.45), yaw: lower.rot, spawn: `spawn.${id}.down` },
    b: { area: upperArea, pos: U(0, STAIRWELL_HALF + 0.35), yaw: upper.rot + Math.PI, spawn: `spawn.${id}.up` },
    walk: {
      // unten: ab der fünften Stufe (Fußhöhe ≈ 1 m) geht es nach oben
      a: { pos: lower.pos, hw: st.width / 2, hd: st.len / 2, rot: lower.rot, minY: 4.5 * st.rise },
      // oben: ab der dritten Stufe im Schacht geht es nach unten
      b: { pos: upper.pos, hw: st.width / 2, hd: STAIRWELL_HALF, rot: upper.rot, maxY: -2.25 * 0.2 },
    },
  });
}
/** halbe Länge der Schachtöffnung (6 Stufen à 0,23 m + Rand) */
const STAIRWELL_HALF = 0.89;
stairsLink('tavern_stairs', 'Obergeschoss', 'tavern', { interior: 'tavern_upper', ...UPPER_STAIRWELLS.tavern });
stairsLink('townhall_stairs', 'Archiv', 'townhall', { interior: 'townhall_upper', ...UPPER_STAIRWELLS.townhall });

// Alter Silberstollen (Mundloch am Nordwaldhang, rostiges Gittertor mit Schloss)
{
  spawns.push({ id: 'spawn.mine.out', area: EXTERIOR, pos: mineFront(2.4, 0), yaw: MINE_GATE_ROT });
  portals.push({
    id: 'portal.mine',
    label: 'Alter Silberstollen',
    a: { area: EXTERIOR, pos: mineFront(0.7, 0), yaw: MINE_GATE_ROT, spawn: 'spawn.mine.out' },
    b: { area: MINE_AREA, pos: MINE_PORTAL_INSIDE.pos, yaw: MINE_PORTAL_INSIDE.yaw, spawn: 'spawn.mine_entry' },
    lock: { key: 'mine_key', breakKraft: 4 },
    lockedText: 'Ein rostiges Gittertor versperrt den Stolleneingang. Das schwere Vorhängeschloss ist neuer als das Tor.',
  });
  navLinks.push(['door.mine.out', 'door.mine.in']);
  // Wetterschacht (q_shaft, Version 2.22): zweiter Zugang über Pelaios’ Knotenseil – erst vorhanden, wenn es hängt
  spawns.push({ id: 'spawn.shaft.out', area: EXTERIOR, pos: [AIR_SHAFT[0] - 0.3, AIR_SHAFT[1] + 1.8], yaw: 0 });
  portals.push({
    id: 'portal.mine_shaft',
    label: 'Wetterschacht',
    a: { area: EXTERIOR, pos: AIR_SHAFT, yaw: 0, spawn: 'spawn.shaft.out' },
    b: { area: MINE_AREA, pos: MINE_SHAFT_INSIDE.pos, yaw: MINE_SHAFT_INSIDE.yaw, spawn: 'spawn.mine_shaft' },
    requiresFlag: 'q_shaft.roped',
    lockedText: 'Ohne ein festes Seil kommt hier niemand hinunter – und niemand wieder herauf.',
    climb: { a: 'Am Knotenseil in den Stollen hinabsteigen', b: 'Am Knotenseil hinaufklettern' },
  });
}

// Offstage-Zuhause
for (const h of OFFSTAGE_HOMES) {
  navNodes.push({ id: h.node, area: OFFSTAGE_AREA, pos: [0, 0] });
  navLinks.push([`door.${h.building}.out`, h.node]);
}
for (const h of INTERIOR_OFFSTAGE) {
  navNodes.push({ id: h.node, area: OFFSTAGE_AREA, pos: [0, 0] });
  navLinks.push([h.from, h.node]);
}

export const EICHENFURT: RegionDef = {
  id: 'eichenfurt',
  name: 'Tal von Eichenfurt',
  terrain: TERRAIN,
  areas,
  beds: INTERIOR_BEDS,
  specials: [...SPECIALS, ...INTERIOR_SPECIALS, ...MINE_SPECIALS],
  buildings: BUILDINGS,
  props: PROPS,
  pickups: [...PICKUPS, ...INTERIOR_PICKUPS, ...MINE_PICKUPS],
  chests: [...CHESTS, ...INTERIOR_CHESTS, ...MINE_CHESTS],
  readables: [...READABLES, ...INTERIOR_READABLES],
  locations: [...LOCATIONS, ...MINE_LOCATIONS],
  navNodes,
  navLinks,
  spawns,
  portals,
  startSpawn: START_SPAWN.id,
  herds: HERDS,
  encounters: ENCOUNTERS,
  traps: TRAPS,
};

export { EXTERIOR, buildingLocalToWorld };
