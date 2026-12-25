import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/math';
import { defaultAppearance } from '../src/data/races';
import type { EncounterDef } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { ENCOUNTERS, WOLF_DEN } from '../src/data/world/eichenfurt/encounters';
import { MINE, MINE_AREA } from '../src/data/world/eichenfurt/mine';
import { createSimEnv, type CreatureAreaLike } from '../src/engine/creatures/env';
import { CreatureSim, type SimEvent, type SimPlayer } from '../src/engine/creatures/sim';
import { noticeContextFor } from '../src/engine/creatures/rules';
import { createNewGame } from '../src/systems/newgame';
import { CollisionWorld } from '../src/world/collision';
import { dungeonPathOptions, parseDungeon } from '../src/world/dungeon';
import { areaColliders } from '../src/world/footprints';
import { createHeightfield } from '../src/world/heightfield';
import { GridPathfinder } from '../src/world/pathgrid';

/**
 * Kreaturen in den echten Bereichen (Silberstollen, Wolfsbau): Umgebung aus Kollision, Dungeonraster und
 * Wegsuche (src/engine/creatures/env.ts) – Ruhe auf begehbarem Grund, Jagd entlang der Gänge, Wände verdecken die Sicht.
 */

const R = EICHENFURT;
const state = createNewGame({ name: 'Wanderer', appearance: defaultAppearance('human', 'm'), outfitId: 'peasant', id: 'cw', hero: { classId: 'fighter', background: 'soldier', bonusTalent: 'natur' } });
const ctx = noticeContextFor(state, { sneaking: false, running: false });

function mineArea(): CreatureAreaLike {
  const grid = parseDungeon(MINE.dungeon!);
  const collision = new CollisionWorld(areaColliders(R, MINE_AREA));
  const pfs = new Map<number, GridPathfinder>();
  return {
    kind: 'interior',
    collision,
    groundAt: () => 0,
    dungeon: grid,
    findPath: (from, to, r) => {
      let pf = pfs.get(r);
      if (!pf) {
        pf = new GridPathfinder(dungeonPathOptions(grid, collision, r));
        pfs.set(r, pf);
      }
      const p = pf.find([from.x, from.z], [to.x, to.z]);
      return p ? p.map(([x, z]) => ({ x, z })) : null;
    },
  };
}

const player = (x: number, z: number): SimPlayer => ({
  x, z, radius: 0.35, present: true, running: false, invisible: false, sanctuary: false, unstoppable: false, lightAvoid: 0, fireAvoid: 0, burnsWebs: false,
});

function run(sim: CreatureSim, seconds: number, p: SimPlayer, dt = 0.05): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let t = 0; t < seconds; t += dt) {
    sim.update(dt, p);
    ev.push(...sim.drain());
  }
  return ev;
}

const mineGroups = ENCOUNTERS.filter((e) => e.area === MINE_AREA);

describe('Silberstollen', () => {
  const area = mineArea();
  const env = () => createSimEnv(area, { getState: () => state, context: () => ctx, random: mulberry32(5) });

  it('alle Gruppen ruhen 40 s lang auf begehbarem Grund (Spielfigur weit weg)', () => {
    const sim = new CreatureSim(env());
    for (const g of mineGroups) sim.addGroup(g);
    expect(sim.creatures.length).toBe(mineGroups.reduce((n, g) => n + g.monsters.length, 0));
    const away = player(-500, -500);
    const bad: string[] = [];
    for (let t = 0; t < 40; t += 0.05) {
      sim.update(0.05, { ...away, present: false });
      sim.drain();
      for (const c of sim.creatures) if (!area.dungeon!.walkableAt(c.x, c.z)) bad.push(`${c.uid}@${c.x.toFixed(1)},${c.z.toFixed(1)}`);
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('Goblinbau: bemerkt die Spielfigur, jagt entlang der Gänge bis zur Berührung', () => {
    const warren = mineGroups.find((g) => g.id === 'enc.mine_warren')!;
    const sim = new CreatureSim(env());
    sim.addGroup(warren);
    const g = sim.creatures.find((c) => c.def.id === 'goblin')!;
    // freie Zelle mit Sichtlinie, 5–8 m vom Goblin
    const e = env();
    let target: { x: number; z: number } | null = null;
    for (let dx = -8; dx <= 8 && !target; dx += 0.5) {
      for (let dz = -8; dz <= 8 && !target; dz += 0.5) {
        const x = g.x + dx, z = g.z + dz;
        const d = Math.hypot(dx, dz);
        if (d < 5 || d > 8 || !e.walkable(x, z, 0.35) || !e.lineOfSight(g.x, g.z, x, z)) continue;
        target = { x, z };
      }
    }
    expect(target).not.toBeNull();
    const ev = run(sim, 8, player(target!.x, target!.z));
    expect(ev.some((x) => x.type === 'notice' && x.uid === g.uid)).toBe(true);
    expect(ev.some((x) => x.type === 'touch')).toBe(true);
    for (const c of sim.creatures) expect(area.dungeon!.walkableAt(c.x, c.z)).toBe(true);
  });

  it('Wände verdecken die Sicht: hinter einer Wand (ohne Sichtlinie) bleibt die Spielfigur unbemerkt', () => {
    const guards = mineGroups.find((g) => g.id === 'enc.mine_guards')!;
    const e = env();
    const sim = new CreatureSim(e);
    sim.addGroup(guards);
    const archer = sim.creatures.find((c) => c.def.id === 'goblin_archer')!;
    let hidden: { x: number; z: number } | null = null;
    for (let dx = -9; dx <= 9 && !hidden; dx += 0.5) {
      for (let dz = -9; dz <= 9 && !hidden; dz += 0.5) {
        const x = archer.x + dx, z = archer.z + dz;
        const d = Math.hypot(dx, dz);
        if (d < 4 || d > 9 || !e.walkable(x, z, 0.35)) continue;
        if (sim.creatures.some((c) => e.lineOfSight(c.x, c.z, x, z) || Math.hypot(c.x - x, c.z - z) < 3)) continue;
        hidden = { x, z };
      }
    }
    expect(hidden).not.toBeNull();
    const ev = run(sim, 4, player(hidden!.x, hidden!.z));
    expect(ev.filter((x) => x.type === 'notice')).toEqual([]);
  });

  it('Verscheucht: Fluchtziele bleiben im Stollen', () => {
    const warren = mineGroups.find((g) => g.id === 'enc.mine_warren')!;
    const sim = new CreatureSim(env());
    sim.addGroup(warren);
    const c0 = sim.creatures[0];
    sim.applyEffect({ kind: 'scare', origin: { x: c0.x + 1, z: c0.z }, radius: 12, duration: 6 });
    run(sim, 6, player(c0.x + 1, c0.z));
    for (const c of sim.creatures) expect(area.dungeon!.walkableAt(c.x, c.z)).toBe(true);
  });
});

describe('Wolfsbau im Außenbereich', () => {
  const hf = createHeightfield(R.terrain);
  const collision = new CollisionWorld(areaColliders(R, 'eichenfurt.exterior'));
  const pe = R.terrain.playExtent;
  const area: CreatureAreaLike = {
    kind: 'exterior',
    collision,
    groundAt: (x, z) => hf.walkHeightAt(x, z),
    walkable: (x, z) => Math.abs(x) < pe && Math.abs(z) < pe && hf.waterDepthAt(x, z) < 0.35,
  };
  const den = ENCOUNTERS.find((g) => g.id === 'enc.wolves_den') as EncounterDef;

  it('ruht am Bau, bemerkt die Spielfigur auf dem Zugang und gibt jenseits der Leine auf', () => {
    const e = createSimEnv(area, { getState: () => state, context: () => ctx, random: mulberry32(9) });
    const sim = new CreatureSim(e);
    sim.addGroup(den);
    run(sim, 20, { ...player(0, 0), present: false });
    for (const c of sim.creatures) expect(e.walkable(c.x, c.z, c.radius)).toBe(true);
    const ev = run(sim, 3, player(WOLF_DEN[0] + 4, WOLF_DEN[1] + 12));
    expect(ev.some((x) => x.type === 'notice')).toBe(true);
    // weit weg (jenseits leashRadius 40): heim
    run(sim, 2, player(WOLF_DEN[0] + 60, WOLF_DEN[1] + 40));
    expect(sim.creatures.every((c) => c.mode === 'return' || c.mode === 'rest' || c.mode === 'search')).toBe(true);
  });
});
