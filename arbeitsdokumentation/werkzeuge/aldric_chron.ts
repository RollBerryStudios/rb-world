import { defaultAppearance } from '../proj/rollberry-world/src/data/races';
import { setDialogScene } from '../proj/rollberry-world/src/systems/conditions';
import { chooseOption, startDialog, type DialogServices } from '../proj/rollberry-world/src/systems/dialog';
import { createNewGame } from '../proj/rollberry-world/src/systems/newgame';
const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
for (const place of ['townhall.desk', 'market.n', 'tavern.seat7', null]) {
  const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'c', now: '2026-01-01T00:00:00.000Z', hero: { classId: 'wizard', background: 'sage', bonusTalent: 'natur' } });
  setDialogScene(place ? { place } : null);
  let v = startDialog(s, 'dlg.aldric', svc);
  const i = v.options.findIndex((o) => /Valdruns Chronik/.test(o.text));
  console.log(place, '| Einstieg:', v.node, '| Antworten:', v.options.length, '| Chronik-Antwort:', i);
  if (i < 0) continue;
  v = chooseOption(s, v, v.options[i].index ?? i, svc);
  console.log('   →', v.node, '::', v.text.slice(0, 110));
  const back = v.options.find((o) => /Rathaus|Danke/.test(o.text));
  if (back) { v = chooseOption(s, v, back.index ?? v.options.indexOf(back), svc); console.log('   danach Chronik-Antwort noch da:', v.options.some((o) => /Valdruns Chronik/.test(o.text))); }
}
