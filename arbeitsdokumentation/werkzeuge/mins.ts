import { EICHENFURT } from '../proj/rollberry-world/src/data/world/eichenfurt';
import { CollisionWorld } from '../proj/rollberry-world/src/world/collision';
import { buildingColliders, deckColliders, interiorColliders, propColliders } from '../proj/rollberry-world/src/world/footprints';
import { buildRegionNavGraph } from '../proj/rollberry-world/src/world/navigation';
const EXT = 'eichenfurt.exterior';
const worlds = new Map<string, CollisionWorld>();
worlds.set(EXT, new CollisionWorld([...buildingColliders(EICHENFURT), ...propColliders(EICHENFURT), ...deckColliders(EICHENFURT)]));
for (const a of EICHENFURT.areas) if (a.interior) worlds.set(a.id, new CollisionWorld(interiorColliders(a.interior)));
const g = buildRegionNavGraph(EICHENFURT, (a) => worlds.get(a) ?? null);
const mins = (a: string, b: string): number => { if (a === b) return 0; const p = g.findPath(a, b); if (!p) return NaN; let d = 0; for (let i = 0; i + 1 < p.length; i++) { const x = g.node(p[i])!, y = g.node(p[i + 1])!; d += x.area === y.area && x.area !== 'offstage' ? Math.hypot(x.pos[0] - y.pos[0], x.pos[1] - y.pos[1]) / 1.35 : (x.area === 'offstage' || y.area === 'offstage' ? 0 : 2); } return d; };
const args = process.argv.slice(2);
if (args[0] === 'near') { const c = g.node(args[1])!; const r = Number(args[2] ?? 25); for (const n of EICHENFURT.navNodes) { if (n.area !== c.area) continue; const d = Math.hypot(n.pos[0] - c.pos[0], n.pos[1] - c.pos[1]); if (d <= r) console.log(n.id.padEnd(24), n.pos.map((v) => v.toFixed(1)).join(','), 'd=' + d.toFixed(1), n.y ? 'y=' + n.y : '', (n as any).swivel ? 'swivel' : ''); } }
else for (const pair of args) { const [a, b] = pair.split('>'); console.log(pair.padEnd(40), mins(a, b).toFixed(0), 'min', (g.findPath(a, b) ?? []).join(' ')); }
