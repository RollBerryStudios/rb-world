// Lager der Gefährten: Übersicht, sieben Nahaufnahmen im Gespräch, Nacht, Tagespositionen.
import { start } from './lib.mjs';
const [URL, OUT, MODE = 'all'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const ALL = ['thorwall', 'yaevis', 'tibba', 'pelaios', 'milo', 'lionora', 'allanon'];
const where = async (id) => { const n = await t.g((i) => window.__game.debug.npc(i), id); return n ? `${n.area.split('.').pop()} ${n.x.toFixed(1)},${n.z.toFixed(1)} ${n.activity ?? ''}` : 'null'; };
const look = async (x, z, tx, tz, name, n = 40) => { await t.tp(A, x, z, Math.atan2(tx - x, tz - z)); await t.frames(n); await t.shot(name); };
if (MODE !== 'faces') {
  for (const h of [3, 6.5, 8, 10.5, 12, 16, 19.5, 23]) { await t.time(h * 60); await t.frames(20); const r = []; for (const id of ALL) r.push(id.slice(0, 4) + ': ' + await where(id)); t.log(String(h), r.join(' | ')); }
  await t.time(14 * 60); await look(64.3, 36, 64, 45, 'camp_day', 70);
  await look(56, 53, 64, 45, 'camp_day2');
  await t.time(20 * 60); await look(64.3, 37, 64, 45, 'camp_evening', 60);
  await look(70, 52, 64, 45, 'camp_evening2');
  await t.time(23.6 * 60); await look(60, 51, 65, 44, 'camp_night', 60);
}
await t.time(20 * 60); await t.frames(30);
for (const id of ALL) {
  if (await t.talk(id)) { await t.frames(30); await t.shot('talk_' + id); await t.endDialog(); await t.frames(4); }
}
await t.done();
