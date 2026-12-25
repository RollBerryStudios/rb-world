import { DIALOGS } from '../proj/rollberry-world/src/data/dialogs';
import { NPC_MAP } from '../proj/rollberry-world/src/data/npcs';
const only = process.argv.slice(2);
const short = (w: unknown) => JSON.stringify(w ?? []).replace(/"/g, '').replace(/dlg\.[a-z_]+\./g, '~');
for (const d of DIALOGS) {
  if (!NPC_MAP[d.npc]) continue;
  if (only.length && !only.includes(d.npc)) continue;
  console.log(`\n##### ${d.npc} (${d.id}) entries: ${d.entries.map((e) => `${short(e.when)}→${e.node}`).join(' | ')}`);
  const ids = [...new Set([...d.entries.map((e) => e.node), ...Object.keys(d.nodes).filter((k) => /^hub/.test(k))])];
  for (const id of ids) {
    const n = d.nodes[id];
    if (!n) continue;
    const vs = typeof n.text === 'string' ? [{ text: n.text, when: undefined as unknown }] : n.text;
    console.log(`  [${id}]`);
    for (const v of vs) console.log(`    ${short((v as { when?: unknown }).when)} :: ${v.text}`);
  }
  const byes = new Set<string>();
  for (const n of Object.values(d.nodes)) for (const o of n.options ?? []) if (!o.goto || o.goto === 'end') byes.add(o.text);
  console.log('  BYE: ' + [...byes].join(' | '));
}
