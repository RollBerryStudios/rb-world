import { DIALOGS } from '../proj/rollberry-world/src/data/dialogs';
import { NPCS, NPC_MAP } from '../proj/rollberry-world/src/data/npcs';
import { defaultAppearance } from '../proj/rollberry-world/src/data/races';
import { startDialog } from '../proj/rollberry-world/src/systems/dialog';
import { createNewGame } from '../proj/rollberry-world/src/systems/newgame';
const svc: any = { openTrade() {}, service() {}, notify() {}, sound() {}, questEvents() {}, itemsGained() {} };
const names = NPCS.map((n) => [n.id, n.name.split(' ')[0]] as const);
let total = 0;
for (const d of DIALOGS) {
  if (!NPC_MAP[d.npc] || d.id.startsWith('test_')) continue;
  const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
  const v = startDialog(s, d.id, svc);
  if (v.ended) continue;
  for (const o of v.options) for (const [id, nm] of names) {
    if (id === d.npc) continue;
    if (new RegExp(`\\b${nm}s?\\b`).test(o.text) && !v.text.includes(nm)) { total++; console.log(`${d.id}: „${o.text}“ nennt ${nm} (noch nicht getroffen, im Text nicht erwähnt)`); }
  }
}
console.log('gesamt', total);
