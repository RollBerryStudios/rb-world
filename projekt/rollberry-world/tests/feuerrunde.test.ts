import { describe, expect, it } from 'vitest';
import { NPCS } from '../src/data/npcs';
import type { ScheduleEntry } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { CollisionWorld } from '../src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../src/world/footprints';
import { buildRegionNavGraph } from '../src/world/navigation';

/**
 * Tagespläne gegen die wirklichen Wege geprüft (Version 2.23). Anlass: Im Plan saßen abends „alle sieben am Feuer“,
 * tatsächlich kam Pelaios erst um halb elf an – die Wege dauern bis zu zweieinhalb Spielstunden (1,35 m/s, eine
 * Spielminute je Sekunde). Szenen mit allen sieben setzen jetzt voraus, dass alle da sind (`withNpcs`); dieser Test
 * stellt sicher, dass es dafür jeden Abend ein Zeitfenster von zwei Stunden gibt.
 */
const EXT = 'eichenfurt.exterior';
const WALK_SPEED = 1.35; // m/s, wie in engine/npcs.ts; eine Spielminute dauert eine Sekunde
const COMPANY = ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon'];
const H = (h: number) => h * 60;

const worlds = new Map<string, CollisionWorld>();
worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
const graph = buildRegionNavGraph(EICHENFURT, (a) => worlds.get(a) ?? null);
const node = (id: string) => EICHENFURT.navNodes.find((n) => n.id === id)!;

/** Wegzeit in Spielminuten zwischen zwei Knoten (entlang des Wegenetzes) */
function walkMinutes(from: string, to: string): number {
  if (from === to) return 0;
  const path = graph.findPath(from, to);
  expect(path, `${from} → ${to}`).toBeTruthy();
  let m = 0;
  for (let i = 0; i + 1 < path!.length; i++) {
    const a = node(path![i]);
    const b = node(path![i + 1]);
    m += a.area === b.area ? Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]) / WALK_SPEED : 2;
  }
  return m;
}
const plan = (id: string, withStory = false): ScheduleEntry[] => NPCS.find((n) => n.id === id)!.schedule.filter((e) => withStory || !e.when);

describe('Abend am Feuer: alle sieben sind wirklich da', () => {
  it('jeder sitzt spätestens um 19:30 am Feuer und bleibt bis mindestens 21:30', () => {
    for (const id of COMPANY) {
      const sch = plan(id);
      const i = sch.findIndex((e) => /^camp\.f[1-7]$/.test(e.node) && e.at >= H(16));
      expect(i, id).toBeGreaterThan(0);
      const arrive = sch[i].at + walkMinutes(sch[i - 1].node, sch[i].node);
      expect(arrive, `${id} kommt um ${(arrive / 60).toFixed(2)} Uhr an`).toBeLessThanOrEqual(H(19.5));
      const leave = sch[i + 1]?.at ?? H(24);
      expect(leave, id).toBeGreaterThanOrEqual(H(21.5));
    }
  });

  it('Yaevis’ Nachtwache: Sie erreicht das Mundloch vor halb eins und bleibt bis fünf', () => {
    const sch = NPCS.find((n) => n.id === 'yaevis')!.schedule;
    const watch = sch.filter((e) => e.node === 'mine.watch');
    expect(watch.map((e) => e.at).sort((a, b) => a - b)).toEqual([0, H(21.5)]);
    const arrive = H(21.5) + walkMinutes('camp.f4', 'mine.watch');
    expect(arrive).toBeLessThanOrEqual(H(24.5));
    // nächster fester Eintrag nach Mitternacht: fünf Uhr am Ufer
    expect(plan('yaevis').find((e) => e.at > 0)!.at).toBe(H(5));
  });

  it('Allanon am Mundloch: Er ist am Vormittag dort und abends rechtzeitig zurück am Feuer', () => {
    const arrive = H(7) + walkMinutes('camp.f5', 'mine.wait');
    expect(arrive).toBeLessThanOrEqual(H(10));
    const fire = plan('allanon').find((e) => e.node === 'camp.f5' && e.at >= H(16))!;
    expect(fire.at + walkMinutes('mine.wait', 'camp.f5')).toBeLessThanOrEqual(H(19.5));
  });

  it('Thorwall und Milo stehen nachmittags eine halbe Stunde gemeinsam an der Brückenfuge', () => {
    const t = plan('thorwall');
    const m = plan('milo');
    const ti = t.findIndex((e) => e.node === 'bridge.joint_t');
    const mi = m.findIndex((e) => e.node === 'bridge.joint_m');
    const from = Math.max(t[ti].at + walkMinutes(t[ti - 1].node, t[ti].node), m[mi].at + walkMinutes(m[mi - 1].node, m[mi].node));
    const until = Math.min(t[ti + 1].at, m[mi + 1].at);
    expect(until - from).toBeGreaterThanOrEqual(30);
  });
});
