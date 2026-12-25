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
const mins = (a: string, b: string): number => { if (a === b) return 0; const p = g.findPath(a, b); if (!p) return NaN; let d = 0; for (let i = 0; i + 1 < p.length; i++) { const x = g.node(p[i])!, y = g.node(p[i + 1])!; d += x.area === y.area && x.area !== 'offstage' ? Math.hypot(x.pos[0] - y.pos[0], x.pos[1] - y.pos[1]) / 1.35 : (x.area === 'offstage' || y.area === 'offstage' ? 0 : 2); } return d; };
const hm = (m: number) => `${Math.floor(((m % 1440) + 1440) % 1440 / 60)}:${String(Math.round(((m % 1440) + 1440) % 1440 % 60)).padStart(2, '0')}`;
const only = process.argv.slice(2);
for (const npc of NPCS) {
  if (only.length && !only.includes(npc.id)) continue;
  const sch = [...npc.schedule.filter((e) => !e.when)].sort((a, b) => a.at - b.at);
  const out = sch.map((cur, i) => { const prev = sch[(i + sch.length - 1) % sch.length]; const t = mins(prev.wander?.length ? prev.wander[0] : prev.node, cur.node); return `${hm(cur.at)} ${cur.node}${cur.wander ? '~' : ''}${t >= 15 ? '(an ' + hm(cur.at + t) + ')' : ''}`; });
  console.log(npc.id.padEnd(9), out.join(' | '));
}
