import { DIALOGS } from '../proj/rollberry-world/src/data/dialogs';
import { defaultAppearance } from '../proj/rollberry-world/src/data/races';
import { startDialog } from '../proj/rollberry-world/src/systems/dialog';
import { createNewGame } from '../proj/rollberry-world/src/systems/newgame';
const svc: any = { openTrade() {}, service() {}, notify() {}, sound() {}, questEvents() {}, itemsGained() {} };
for (const id of process.argv.slice(2)) {
  const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
  const v = startDialog(s, `dlg.${id}`, svc);
  console.log(`== ${id} [${v.nodeId}] ${v.text}`);
  for (const o of v.options) console.log(`   ${o.enabled ? '·' : 'x'} ${o.text}`);
}
