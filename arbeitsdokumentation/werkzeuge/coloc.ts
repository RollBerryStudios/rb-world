import { NPCS } from '../proj/rollberry-world/src/data/npcs';
const hm = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
type Iv = { npc: string; node: string; a: number; b: number };
const ivs: Iv[] = [];
for (const n of NPCS) {
  const sch = [...n.schedule.filter((e) => !e.when)].sort((x, y) => x.at - y.at);
  sch.forEach((e, i) => { const nx = sch[(i + 1) % sch.length]; let b = nx.at; if (b <= e.at) b = 1440; for (const node of e.wander?.length ? [] : [e.node]) ivs.push({ npc: n.id, node, a: e.at, b }); });
}
const seen = new Set<string>();
for (const x of ivs) for (const y of ivs) {
  if (x.npc >= y.npc || x.node !== y.node || x.node.startsWith('home.') ) continue;
  const a = Math.max(x.a, y.a), b = Math.min(x.b, y.b);
  if (b - a > 0) { const k = `${x.npc}+${y.npc}@${x.node}`; if (!seen.has(k)) { seen.add(k); console.log(`${x.npc} und ${y.npc} gleichzeitig auf ${x.node}: ${hm(a)}–${hm(b)}`); } }
}
console.log('fertig');
