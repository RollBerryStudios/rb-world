import { EICHENFURT } from '../proj/rollberry-world/src/data/world/eichenfurt';
import { NPCS } from '../proj/rollberry-world/src/data/npcs';
import { CollisionWorld } from '../proj/rollberry-world/src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../proj/rollberry-world/src/world/footprints';
import { buildRegionNavGraph } from '../proj/rollberry-world/src/world/navigation';
const EXT = 'eichenfurt.exterior';
const worlds = new Map<string, CollisionWorld>();
worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
const g = buildRegionNavGraph(EICHENFURT, (a) => worlds.get(a) ?? null);
const node = (id: string) => EICHENFURT.navNodes.find((n) => n.id === id)!;
const len = (a: string, b: string): number => {
  const p = (g as any).findPath ? (g as any).findPath(a, b) : (g as any).path(a, b);
  if (!p) return NaN;
  let d = 0;
  for (let i = 0; i + 1 < p.length; i++) { const x = node(p[i]), y = node(p[i + 1]); if (x.area === y.area) d += Math.hypot(x.pos[0] - y.pos[0], x.pos[1] - y.pos[1]); else d += 1.5; }
  return d;
};
const args = process.argv.slice(2);
if (args.length === 2) { console.log(args.join(' → '), len(args[0], args[1]).toFixed(0), 'm', (len(args[0], args[1]) / 1.35 / 60).toFixed(2), 'h'); }
else for (const id of ['thorwall', 'milo', 'pelaios', 'tibba', 'yaevis', 'lionora', 'allanon']) {
  const sch = NPCS.find((x) => x.id === id)!.schedule.filter((e) => !e.when);
  const out: string[] = [];
  for (let i = 0; i < sch.length; i++) { const prev = sch[(i + sch.length - 1) % sch.length]; const d = len(prev.node, sch[i].node); const arr = sch[i].at + d / 1.35; out.push(`${sch[i].node}@${Math.floor(sch[i].at / 60)}:${String(Math.round(sch[i].at % 60)).padStart(2, '0')}→an ${Math.floor(arr / 60)}:${String(Math.round(arr % 60)).padStart(2, '0')}(${d.toFixed(0)}m)`); }
  console.log(id.padEnd(9), out.join(' | '));
}
