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
const node = (id: string) => g.node(id);
const mins = (a: string, b: string): number => {
  if (a === b) return 0;
  const p = g.findPath(a, b);
  if (!p) return NaN;
  let d = 0;
  for (let i = 0; i + 1 < p.length; i++) { const x = node(p[i])!, y = node(p[i + 1])!; d += x.area === y.area && x.area !== 'offstage' ? Math.hypot(x.pos[0] - y.pos[0], x.pos[1] - y.pos[1]) / 1.35 : (x.area === 'offstage' || y.area === 'offstage' ? 0 : 2); }
  return d;
};
const hm = (m: number) => `${Math.floor(((m % 1440) + 1440) % 1440 / 60)}:${String(Math.round(((m % 1440) + 1440) % 1440 % 60)).padStart(2, '0')}`;
const verbose = process.argv.includes('-v');
let n = 0;
for (const npc of NPCS) {
  const sch = [...npc.schedule.filter((e) => !e.when)].sort((a, b) => a.at - b.at);
  const lines: string[] = [];
  for (let i = 0; i < sch.length; i++) {
    const prev = sch[(i + sch.length - 1) % sch.length];
    const cur = sch[i];
    const next = sch[(i + 1) % sch.length];
    const from = prev.wander?.length ? prev.wander[0] : prev.node;
    const t = mins(from, cur.node);
    const arrive = cur.at + t;
    let nextAt = next.at; if (nextAt <= cur.at) nextAt += 1440;
    const stay = nextAt - arrive;
    const y = node(cur.node)?.y ?? 0;
    const flags: string[] = [];
    if (Number.isNaN(t)) flags.push('KEIN WEG');
    else if (stay <= 0) flags.push(`KOMMT NIE AN (Weg ${t.toFixed(0)} min, an ${hm(arrive)}, weiter ${hm(nextAt)})`);
    else if (stay < 20 && sch.length > 1) flags.push(`nur ${stay.toFixed(0)} min dort (an ${hm(arrive)}, weiter ${hm(nextAt)})`);
    else if (t > 100) flags.push(`langer Weg ${t.toFixed(0)} min (an ${hm(arrive)})`);
    if (y >= 0.2 && !['sit', 'read', 'drink', 'sleep', 'pray'].includes(cur.activity)) flags.push(`steht auf Sitz/Bett (${cur.activity}, y=${y})`);
    if (cur.activity === 'sit' && y < 0.2) flags.push('sitzt ohne Sitz');
    if (flags.length || verbose) lines.push(`   ${hm(cur.at)} ${cur.node} [${cur.activity}] ${flags.join('; ')}`);
    n += flags.length;
  }
  if (lines.length) console.log(npc.id + '\n' + lines.join('\n'));
}
console.log('Auffälligkeiten', n);
