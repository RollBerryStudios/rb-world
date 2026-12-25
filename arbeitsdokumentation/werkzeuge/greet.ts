import { DIALOGS } from '../proj/rollberry-world/src/data/dialogs';
import { NPC_MAP } from '../proj/rollberry-world/src/data/npcs';
const mode = process.argv[2] ?? 'hour';
for (const d of DIALOGS) {
  if (!NPC_MAP[d.npc]) continue;
  const ids = [...new Set(d.entries.map((e) => e.node))];
  for (const id of ids) {
    const n = d.nodes[id];
    const vs = typeof n.text === 'string' ? [{ text: n.text, when: undefined as unknown }] : n.text;
    for (const v of vs) {
      const w = JSON.stringify((v as { when?: unknown }).when ?? []);
      if (mode === 'hour' && !w.includes('"hour"')) continue;
      if (mode === 'hour' && w.includes('"npcAt"')) continue;
      console.log(`${d.npc}.${id} ${w.replace(/"/g, '').slice(0, 90)} :: ${v.text.slice(0, 170)}`);
    }
  }
}
