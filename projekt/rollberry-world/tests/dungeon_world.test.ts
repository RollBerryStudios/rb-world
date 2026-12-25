import { describe, expect, it } from 'vitest';
import type { SpecialDef, Vec2 } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { ENCOUNTERS, GOBLIN_CAMP, NIGHT_WOLVES, TRAPS, WOLF_DEN } from '../src/data/world/eichenfurt/encounters';
import { MINE, MINE_AREA, MINE_PORTAL_INSIDE } from '../src/data/world/eichenfurt/mine';
import { CollisionWorld } from '../src/world/collision';
import { dungeonColliders, dungeonPathOptions, parseDungeon, spanAcross } from '../src/world/dungeon';
import { areaColliders } from '../src/world/footprints';
import { createHeightfield } from '../src/world/heightfield';
import { buildRegionNavGraph } from '../src/world/navigation';
import { GridPathfinder } from '../src/world/pathgrid';

const R = EICHENFURT;
const EXT = 'eichenfurt.exterior';
const grid = parseDungeon(MINE.dungeon!);
const mineWorld = new CollisionWorld(areaColliders(R, MINE_AREA));
const mineWalls = new CollisionWorld(dungeonColliders(MINE));
const extWorld = new CollisionWorld(areaColliders(R, EXT));
const hf = createHeightfield(R.terrain);
const special = (id: string): SpecialDef => {
  const s = R.specials.find((x) => x.id === id);
  if (!s) throw new Error(`Sonderobjekt ${id} fehlt`);
  return s;
};

/** Begehbar und frei: Stollen = begehbare Zelle + kein Kollider im Radius */
function freeInMine(p: Vec2, r: number, ignore: string[] = []): boolean {
  if (!grid.walkableAt(p[0], p[1])) return false;
  return !mineWorld.query(p[0], p[1], r - 1e-6).some((c) => !c.id || !ignore.includes(c.id));
}

/** Außen frei von Baum-/Felsplätzen: in einer Lichtung (≥ 1 m innen) oder auf einem Weg */
function clearOfVegetation(p: Vec2): boolean {
  const inClearing = R.terrain.clearings.some((c) => Math.hypot(p[0] - c.pos[0], p[1] - c.pos[1]) <= c.radius - 1);
  return inClearing || hf.roadDistance(p[0], p[1]) <= 0.5;
}

describe('Region: Silberstollen eingebunden', () => {
  it('Bereich, Portal mit Schloss, Spawns, Türknoten und Link', () => {
    const area = R.areas.find((a) => a.id === MINE_AREA);
    expect(area?.kind).toBe('interior');
    expect(area?.interior?.dungeon).toBeDefined();
    const portal = R.portals.find((p) => p.id === 'portal.mine')!;
    expect(portal).toBeDefined();
    expect(portal.a.area).toBe(EXT);
    expect(portal.b.area).toBe(MINE_AREA);
    expect(portal.lock?.key).toBe('mine_key');
    expect(portal.lockedText).toMatch(/Gittertor/);
    for (const id of ['spawn.mine_entry', 'spawn.mine_beam_far', 'spawn.mine_beam_near', 'spawn.mine.out']) expect(R.spawns.some((s) => s.id === id), id).toBe(true);
    expect(portal.b.spawn).toBe('spawn.mine_entry');
    expect(portal.a.spawn).toBe('spawn.mine.out');
    expect(R.navLinks).toContainEqual(['door.mine.out', 'door.mine.in']);
    for (const id of ['door.mine.in', 'mine.cage']) expect(R.navNodes.find((n) => n.id === id)?.area).toBe(MINE_AREA);
    expect(R.navNodes.find((n) => n.id === 'door.mine.out')?.area).toBe(EXT);
    // Portalseite außen liegt vor dem Tor und ist frei
    expect(extWorld.circleOverlaps(portal.a.pos[0], portal.a.pos[1], 0.3)).toBe(false);
  });

  it('Orte (Karte/HUD)', () => {
    const loc = (id: string) => R.locations.find((l) => l.id === id);
    expect(loc('loc.wolfden')).toMatchObject({ name: 'Wolfsbau', area: EXT, pos: [-140, -34], radius: 14, mapLabel: true });
    expect(loc('loc.goblin_camp')).toMatchObject({ name: 'Goblinlager', area: EXT, pos: [150, -62], radius: 16, mapLabel: true });
    expect(loc('loc.mine')).toMatchObject({ name: 'Alter Silberstollen', area: EXT, pos: [-44, -96], radius: 12, mapLabel: true });
    expect(loc('loc.mine_cells')).toMatchObject({ name: 'Gefangenenzellen', area: MINE_AREA });
    expect(loc('loc.mine_hall')).toMatchObject({ name: 'Krummzahns Halle', area: MINE_AREA });
    expect(loc('loc.mine_cells')?.mapLabel).toBeUndefined();
  });

  it('IDs sind regionsweit eindeutig', () => {
    const ids = [
      ...R.chests.map((c) => c.id), ...R.pickups.map((p) => p.id), ...R.specials.map((s) => s.id), ...R.readables.map((r) => r.id),
      ...(R.encounters ?? []).map((e) => e.id), ...(R.traps ?? []).map((t) => t.id), ...R.portals.map((p) => p.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    const checks = R.specials.filter((s) => s.action).map((s) => s.action!.id);
    expect(new Set(checks).size).toBe(checks.length);
  });
});

describe('Silberstollen: Platzierungen auf begehbaren Zellen', () => {
  it('Truhen, Aufsammelobjekte, Sonderobjekte, Spawns, Navigationsknoten, Portal', () => {
    const bad: string[] = [];
    for (const c of R.chests.filter((x) => x.area === MINE_AREA)) if (!grid.walkableAt(...c.pos) || mineWalls.circleOverlaps(c.pos[0], c.pos[1], 0.3)) bad.push(c.id);
    for (const p of R.pickups.filter((x) => x.area === MINE_AREA)) if (!freeInMine(p.pos, 0.15)) bad.push(p.id);
    for (const s of R.specials.filter((x) => x.area === MINE_AREA)) if (!grid.walkableAt(...s.pos) || mineWalls.circleOverlaps(s.pos[0], s.pos[1], 0.3)) bad.push(s.id);
    for (const s of R.spawns.filter((x) => x.area === MINE_AREA)) if (!freeInMine(s.pos, 0.4)) bad.push(s.id);
    for (const n of R.navNodes.filter((x) => x.area === MINE_AREA)) if (!freeInMine(n.pos, 0.35)) bad.push(n.id);
    if (!freeInMine(MINE_PORTAL_INSIDE.pos, 0.35)) bad.push('portal.mine:b');
    expect(bad).toEqual([]);
  });

  it('Hindernisse stehen auf den markierten Zellen (O = Felsbrocken, W = Mauer), der Käfig auf freiem Boden', () => {
    const boulder = special('chk.mine_boulder');
    const wall = special('chk.mine_loose_stones');
    expect(grid.at(...grid.cellOf(...boulder.pos))).toBe('O');
    expect(grid.at(...grid.cellOf(...wall.pos))).toBe('W');
    const cage = special('mine.cage');
    for (const [dx, dz] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) expect(grid.walkableAt(cage.pos[0] + dx, cage.pos[1] + dz)).toBe(true);
    // Tills Knoten sitzt im Käfig
    const node = R.navNodes.find((n) => n.id === 'mine.cage')!;
    expect(Math.hypot(node.pos[0] - cage.pos[0], node.pos[1] - cage.pos[1])).toBeLessThan(0.3);
  });

  it('Fallen liegen in Gängen auf begehbaren Zellen', () => {
    const mineTraps = TRAPS.filter((t) => t.area === MINE_AREA);
    expect(mineTraps.map((t) => `${t.id}:${t.kind}`).sort()).toEqual(['trap.mine_bell:bell', 'trap.mine_darts:darts', 'trap.mine_pit:pit', 'trap.mine_rockfall:rockfall']);
    for (const t of mineTraps) {
      expect(grid.walkableAt(...t.pos), t.id).toBe(true);
      expect(mineWalls.circleOverlaps(t.pos[0], t.pos[1], 0.3), t.id).toBe(false);
    }
  });

  it('Begegnungsmonster im Stollen stehen frei (r = 0.4) auf begehbaren Zellen', () => {
    const bad: string[] = [];
    for (const e of ENCOUNTERS.filter((x) => x.area === MINE_AREA)) {
      for (const m of e.monsters) if (!freeInMine(m.pos, 0.4)) bad.push(`${e.id}:${m.id}`);
      expect(grid.walkableAt(...e.center), e.id).toBe(true);
    }
    expect(bad).toEqual([]);
  });

  it('vom Portal ist alles erreichbar (Schatzkammer: Hindernisse sind schaltbar und hier entfernt)', () => {
    const pf = new GridPathfinder(dungeonPathOptions(grid, mineWorld, 0.35));
    const start = MINE_PORTAL_INSIDE.pos;
    const targets: [string, Vec2][] = [
      ...R.chests.filter((x) => x.area === MINE_AREA).map((c): [string, Vec2] => [c.id, c.pos]),
      ...R.pickups.filter((x) => x.area === MINE_AREA).map((p): [string, Vec2] => [p.id, p.pos]),
      ...R.specials.filter((x) => x.area === MINE_AREA).map((s): [string, Vec2] => [s.id, s.pos]),
      ...TRAPS.filter((x) => x.area === MINE_AREA).map((t): [string, Vec2] => [t.id, t.pos]),
      ...ENCOUNTERS.filter((x) => x.area === MINE_AREA).flatMap((e) => e.monsters.map((m): [string, Vec2] => [`${e.id}:${m.id}`, m.pos])),
      ...R.spawns.filter((x) => x.area === MINE_AREA).map((s): [string, Vec2] => [s.id, s.pos]),
    ];
    const bad: string[] = [];
    for (const [id, p] of targets) {
      const path = pf.find(start, p, { snapRadius: 1.5 });
      if (!path) bad.push(id);
      else {
        const end = path[path.length - 1] ?? start;
        if (Math.hypot(end[0] - p[0], end[1] - p[1]) > 1.6) bad.push(`${id} (nur bis ${end.map((v) => v.toFixed(1))})`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('Begegnungen: Gruppen, Bereiche und Positionen', () => {
  const enc = (id: string) => ENCOUNTERS.find((e) => e.id === id)!;
  it('alle Gruppen mit Bereich und Kreaturen (IDs stabil)', () => {
    const table: [string, string, string[]][] = [
      ['enc.wolves_den', EXT, ['w1:wolf', 'w2:wolf', 'alpha:dire_wolf']],
      ['enc.night_wolves', EXT, ['w1:wolf', 'w2:wolf']],
      ['enc.goblin_camp', EXT, ['g1:goblin', 'g2:goblin', 'a1:goblin_archer']],
      ['enc.crypt_guardians', 'eichenfurt.crypt', ['s1:skeleton', 's2:skeleton']],
      ['enc.ruin_night', EXT, ['s1:skeleton', 's2:skeleton', 'a1:skeleton_archer', 'cap:skeleton_captain']],
      ['enc.mine_rats', MINE_AREA, ['r1:rat', 'r2:rat']],
      ['enc.mine_spiders', MINE_AREA, ['s1:spider_small', 's2:spider_small', 'queen:spider']],
      ['enc.mine_guards', MINE_AREA, ['g1:goblin', 'a1:goblin_archer']],
      ['enc.mine_warren', MINE_AREA, ['g1:goblin', 'g2:goblin', 'a1:goblin_archer']],
      ['enc.mine_boss', MINE_AREA, ['boss:goblin_boss', 'worg:worg', 'g1:goblin']],
    ];
    expect(ENCOUNTERS.map((e) => e.id)).toEqual(table.map((t) => t[0]));
    expect(R.encounters).toBe(ENCOUNTERS);
    expect(R.traps).toBe(TRAPS);
    for (const [id, area, monsters] of table) {
      const e = enc(id);
      expect(e.area, id).toBe(area);
      expect(e.monsters.map((m) => `${m.id}:${m.monster}`), id).toEqual(monsters);
      // Mittelpunkt liegt bei den Kreaturen
      for (const m of e.monsters) expect(Math.hypot(m.pos[0] - e.center[0], m.pos[1] - e.center[1]), `${id}:${m.id}`).toBeLessThan(12);
    }
    expect(enc('enc.wolves_den').monsters.find((m) => m.id === 'alpha')?.name).toBe('Graufell');
    expect(enc('enc.ruin_night').monsters.find((m) => m.id === 'cap')?.name).toBe('Hauptmann Varn');
    expect(enc('enc.mine_boss').monsters.find((m) => m.id === 'boss')?.name).toBe('Krummzahn');
    expect(enc('enc.mine_boss').monsters.find((m) => m.id === 'worg')?.name).toBe('Schattenfang');
  });

  it('Außenbegegnungen: Monster in Lichtungen bzw. auf Wegen und frei von Gebäuden/Requisiten (r = 0.5)', () => {
    const bad: string[] = [];
    for (const e of ENCOUNTERS.filter((x) => x.area === EXT)) {
      for (const m of e.monsters) {
        if (!clearOfVegetation(m.pos)) bad.push(`${e.id}:${m.id} (Wald)`);
        if (extWorld.circleOverlaps(m.pos[0], m.pos[1], 0.5)) bad.push(`${e.id}:${m.id} (Kollision)`);
        if (hf.waterDepthAt(m.pos[0], m.pos[1]) > 0) bad.push(`${e.id}:${m.id} (Wasser)`);
      }
    }
    expect(bad).toEqual([]);
    expect(Math.hypot(enc('enc.wolves_den').center[0] - WOLF_DEN[0], enc('enc.wolves_den').center[1] - WOLF_DEN[1])).toBe(0);
    expect(enc('enc.goblin_camp').center).toEqual(GOBLIN_CAMP);
    expect(enc('enc.night_wolves').center).toEqual(NIGHT_WOLVES);
  });

  it('Gruftwächter stehen frei in der Gruft', () => {
    const crypt = new CollisionWorld(areaColliders(R, 'eichenfurt.crypt'));
    for (const m of enc('enc.crypt_guardians').monsters) {
      expect(crypt.circleOverlaps(m.pos[0], m.pos[1], 0.45), m.id).toBe(false);
      expect(Math.abs(m.pos[0]) < 6.8 && Math.abs(m.pos[1]) < 4.8, m.id).toBe(true);
    }
  });
});

describe('Sonderobjekte, Truhen, Lesbares', () => {
  it('Proben-/Aktionsobjekte: Art, Darstellung und Ort', () => {
    expect(special('chk.wolves_drive')).toMatchObject({ kind: 'check', model: 'den', area: EXT });
    const d = Math.hypot(special('chk.wolves_drive').pos[0] - WOLF_DEN[0], special('chk.wolves_drive').pos[1] - WOLF_DEN[1]);
    expect(d).toBeGreaterThan(18);
    expect(d).toBeLessThan(25);
    expect(d).toBeGreaterThan(ENCOUNTERS[0].aggroRadius ?? 0); // außerhalb des Entdeckungsradius
    expect(special('chk.farm_tracks')).toMatchObject({ kind: 'check', model: 'tracks', pos: [-76, 132] });
    expect(special('chk.cart_tracks')).toMatchObject({ kind: 'check', model: 'cart_wreck' });
    expect(Math.hypot(special('chk.cart_tracks').pos[0] - 80, special('chk.cart_tracks').pos[1] - 2)).toBeLessThan(9);
    expect(hf.roadDistance(...special('chk.cart_tracks').pos)).toBeGreaterThan(0.5); // neben dem Ostweg, nicht darauf
    expect(special('chk.mine_beam')).toMatchObject({ kind: 'check', model: 'beam', area: MINE_AREA });
    expect(special('chk.mine_boulder')).toMatchObject({ kind: 'check', model: 'boulder', area: MINE_AREA });
    expect(special('chk.mine_loose_stones')).toMatchObject({ kind: 'check', model: 'loose_stones', area: MINE_AREA });
    expect(special('mine.cage')).toMatchObject({ kind: 'cage', area: MINE_AREA });
    expect(special('mine.cage').lock?.key).toBe('cage_key');
    expect(special('ruin.bones')).toMatchObject({ kind: 'bones', label: 'Knochenhaufen', area: EXT });
    expect(Math.hypot(special('ruin.bones').pos[0] - 128, special('ruin.bones').pos[1] + 140)).toBeLessThan(12);
  });

  it('Truhen und Aufsammelobjekte im Stollen und Lager', () => {
    const ch = (id: string) => R.chests.find((c) => c.id === id)!;
    expect(ch('chest.goblin_camp')).toMatchObject({ model: 'crate', area: EXT });
    expect(ch('chest.goblin_camp').contents.map((c) => c.id)).toContain('goblin_orders');
    for (const id of ['chest.mine_ledge', 'chest.mine_warren', 'chest.mine_vault', 'chest.mine_boss']) {
      expect(ch(id).area, id).toBe(MINE_AREA);
      expect(ch(id).contents.length, id).toBeGreaterThan(0);
    }
    expect(ch('chest.mine_warren').lock).toBeDefined();
    expect(ch('chest.mine_vault').lock).toBeDefined();
    expect(ch('chest.mine_vault').contents.map((c) => c.id)).toContain('sword_moonsilver');
    for (const id of ['pk.mine_spider_ore', 'pk.mine_spider_potion', 'pk.mine_spider_hidden', 'pk.mine_spider_hidden_coins']) {
      expect(R.pickups.find((p) => p.id === id)?.area, id).toBe(MINE_AREA);
    }
    // Sims-Truhe nur über den Umweg oder den Balken
    const near = R.spawns.find((s) => s.id === 'spawn.mine_beam_near')!.pos;
    const far = R.spawns.find((s) => s.id === 'spawn.mine_beam_far')!.pos;
    const ledge = ch('chest.mine_ledge').pos;
    expect(Math.hypot(ledge[0] - far[0], ledge[1] - far[1])).toBeLessThan(Math.hypot(ledge[0] - near[0], ledge[1] - near[1]));
  });

  it('Netzsperre (mine.webs) liegt im einzigen Zugang zur Spinnenhöhle und ist schaltbar', () => {
    const s = special('mine.webs');
    expect(s).toMatchObject({ kind: 'check', model: 'webs', area: MINE_AREA });
    const grid = parseDungeon(MINE.dungeon!);
    expect(grid.walkableAt(...s.pos)).toBe(true);
    const sp = spanAcross(grid, ...s.pos);
    const width = Math.hypot(sp.b[0] - sp.a[0], sp.b[1] - sp.a[1]);
    expect(width).toBeLessThanOrEqual(2.05);
    // gleicher Kollider wie im Builder (dndObjects, Modell 'webs'): von Wand zu Wand, 0,6 m tief
    const world = new CollisionWorld([
      ...areaColliders(R, MINE_AREA),
      { kind: 'box', x: (sp.a[0] + sp.b[0]) / 2, z: (sp.a[1] + sp.b[1]) / 2, hw: width / 2 - 0.06, hd: 0.3, rot: sp.axis === 'x' ? 0 : Math.PI / 2, y0: -0.5, y1: 2.7, tag: 'furniture', id: s.id, blocksView: false },
    ]);
    const pf = new GridPathfinder(dungeonPathOptions(grid, world, 0.35));
    const ore = R.pickups.find((p) => p.id === 'pk.mine_spider_ore')!.pos;
    const blocked = pf.find(MINE_PORTAL_INSIDE.pos, ore, { snapRadius: 1.5 });
    const end = blocked?.[blocked.length - 1];
    expect(!end || Math.hypot(end[0] - ore[0], end[1] - ore[1]) > 5).toBe(true);
    world.setEnabled(s.id, false);
    const pf2 = new GridPathfinder(dungeonPathOptions(grid, world, 0.35));
    const open = pf2.find(MINE_PORTAL_INSIDE.pos, ore, { snapRadius: 1.5 })!;
    expect(Math.hypot(open[open.length - 1][0] - ore[0], open[open.length - 1][1] - ore[1])).toBeLessThan(1.6);
    // Erfolg setzt das Flag, das die Welt zum Ausblenden nutzt
    const action = (s as unknown as { action?: { effects?: { type: string; flag?: string }[]; hideAfterSuccess?: boolean } }).action;
    expect(action?.hideAfterSuccess).toBe(true);
    expect(action?.effects?.some((e) => e.type === 'setFlag' && e.flag === 'mine.webs_burned')).toBe(true);
  });

  it('Kopfgeldtafel am Brückenwachturm', () => {
    const r = R.readables.find((x) => x.id === 'read.bounty_board')!;
    expect(r.area).toBe(EXT);
    expect(Math.hypot(r.pos[0] - 30, r.pos[1])).toBeLessThan(4);
    expect(r.effects).toEqual([{ type: 'setFlag', flag: 'bounty.read' }]);
    expect(r.text).toMatch(/Ida/);
    expect(r.text).toMatch(/Rhogar/);
    expect(r.text).toMatch(/Wendel/);
    expect(r.text).toMatch(/20 Gold/);
    expect(R.props.some((p) => p.id === 'bounty.board' && p.type === 'notice_board')).toBe(true);
  });
});

describe('Außenbereich: Wege, Lichtungen, Navigation', () => {
  it('neue Pfade führen zu Wolfsbau, Goblinlager und Stolleneingang', () => {
    const road = (id: string) => R.terrain.roads.find((r) => r.id === id)!;
    const end = (id: string) => road(id).points[road(id).points.length - 1];
    expect(Math.hypot(end('wolf_path')[0] - WOLF_DEN[0], end('wolf_path')[1] - WOLF_DEN[1])).toBeLessThan(6);
    expect(Math.hypot(end('camp_path')[0] - GOBLIN_CAMP[0], end('camp_path')[1] - GOBLIN_CAMP[1])).toBeLessThan(10);
    const portal = R.portals.find((p) => p.id === 'portal.mine')!;
    expect(Math.hypot(end('mine_path')[0] - portal.a.pos[0], end('mine_path')[1] - portal.a.pos[1])).toBeLessThan(3);
    // Mondlichtung bleibt die erste Lichtung (Hexenring)
    expect(R.terrain.clearings[0].pos).toEqual([105, -75]);
  });

  it('Stollen ist über das Navigationsnetz vom Marktplatz erreichbar (Tür-Link wie bei Innenräumen)', () => {
    const worlds = new Map<string, CollisionWorld>();
    const g = buildRegionNavGraph(R, (a) => {
      if (a === 'offstage') return null;
      let w = worlds.get(a);
      if (!w) worlds.set(a, (w = new CollisionWorld(areaColliders(R, a))));
      return w;
    });
    const p = g.findPath('market.n', 'mine.cage');
    expect(p).not.toBeNull();
    expect(p).toContain('door.mine.out');
    expect(p).toContain('door.mine.in');
    expect(g.pathCost(['door.mine.out', 'door.mine.in'])).toBe(1);
    for (const n of g.nodesInArea(MINE_AREA)) expect(g.isConnected(n.id, 'market.n'), n.id).toBe(true);
  });
});
