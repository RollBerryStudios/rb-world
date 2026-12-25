import { DIALOGS } from '../proj/rollberry-world/src/data/dialogs';
import { NPC_MAP } from '../proj/rollberry-world/src/data/npcs';
const skip = new Set(['allanon', 'milo', 'yaevis', 'tibba', 'pelaios', 'thorwall', 'lionora']);
for (const d of DIALOGS) {
  if (!NPC_MAP[d.npc] || skip.has(d.npc)) continue;
  for (const id of [...new Set(d.entries.map((e) => e.node))]) {
    const n = d.nodes[id];
    const vs = typeof n.text === 'string' ? [{ text: n.text }] : n.text;
    const def = vs.filter((v) => !(v as { when?: unknown[] }).when?.length);
    for (const v of def) console.log(`${d.npc}.${id} :: ${v.text.slice(0, 200)}`);
    if (!def.length) console.log(`${d.npc}.${id} :: (KEINE Variante ohne Bedingung)`);
  }
}
