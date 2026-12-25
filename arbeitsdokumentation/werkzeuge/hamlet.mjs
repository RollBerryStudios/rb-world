// Weiler Lindenbruch: Ort ansehen, Tagesabläufe, Auftrag q_wool durchspielen, Innenräume.
import { start } from './lib.mjs';
const [URL, OUT, MODE = 'all'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); const i = o ? o.index : -1; t.log('Option', re.source, i >= 0 ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch')); if (i >= 0) { await t.g((k) => window.__game.chooseDialogOption(k), i); await t.frames(6); } return i >= 0; };
const q = () => t.g(() => { const x = window.__game.debug.state().quests.q_wool; return x ? [x.status, x.stage, x.ending] : null; });
const inv = (id) => t.g((i) => { const s = window.__game.debug.state().inventory.stacks.find((x) => x.id === i); return s ? s.qty : 0; }, id);
const look = async (x, z, tx, tz, name, n = 40) => { await t.tp(A, x, z, Math.atan2(tx - x, tz - z)); await t.frames(n); await t.shot(name); };
await t.time(10 * 60);
if (MODE !== 'quest') {
  await look(-103, 3, -108, 26, 'junction', 70);
  await look(-106, 14, -109, 30, 'yard');
  await look(-101, 22, -117, 28, 'weaver');
  await look(-112, 34, -100, 33, 'hut');
  await look(-105.5, 36.5, -104, 50, 'pasture');
  await look(-120, 50.5, -127, 50.5, 'bellspot');
  for (const [h, name] of [[7, '07'], [10.5, '1030'], [12.3, '1220'], [14, '14'], [20, '20'], [23, '23']]) {
    await t.time(h * 60); await t.frames(30);
    for (const id of ['hilde', 'alma']) { const n = await t.g((i) => window.__game.debug.npc(i), id); t.log(name, id, n ? `${n.area.split('.').pop()} ${n.x.toFixed(1)},${n.z.toFixed(1)} ${n.activity ?? ''} present=${n.present}` : 'null'); }
  }
  await t.time(20.5 * 60); await look(-104, 14, -109, 30, 'evening', 50);
}
// Auftrag
await t.time(14 * 60); await t.frames(30);
if (await t.talk('hilde')) { await t.frames(25); await t.shot('hilde'); await pick(/Webstuhl steht still/); await pick(/Ich suche die Glocke/); await t.endDialog(); }
t.log('nach Annahme', JSON.stringify(await q()));
const hildeArea = (await t.g(() => window.__game.debug.npc('hilde'))).area;
await t.tp(hildeArea, 0, 1.5, Math.PI); await t.frames(40); await t.shot('weaver_in');
let got = false;
for (const [x, z] of [[-124.5, 50.5], [-125.5, 49.4], [-125.5, 51.6], [-124.7, 51.3]]) {
  await t.tp(A, x, z, Math.atan2(-125.5 - x, 50.5 - z)); await t.frames(6);
  const sel = await t.g(() => window.__game.debug.selection());
  t.log('sel', JSON.stringify(sel));
  if (sel && sel.id && sel.id.includes('sheep_bell') && sel.inRange) { await t.shot('bell'); await t.page.keyboard.press('e'); await t.frames(40); got = true; break; }
}
t.log('Glocke', got, await inv('sheep_bell'), JSON.stringify(await q()));
if (await t.talk('alma')) { await t.frames(25); await t.shot('alma'); await pick(/Glocke deines Leithammels gefunden/); await t.frames(10); await t.endDialog(); }
t.log('nach Alma', JSON.stringify(await q()), 'Vlies', await inv('fleece'), 'Glocke', await inv('sheep_bell'));
if (await t.talk('hilde')) { await t.frames(10); await pick(/Hier ist Wolle/); await t.frames(20); await t.shot('done'); await t.endDialog(); }
t.log('Ende', JSON.stringify(await q()), 'Vlies', await inv('fleece'), 'Umhang', await inv('cloak_wool'));
await t.frames(60);
await t.g(() => window.__game.useItem('cloak_wool')); await t.frames(20);
await look(-106, 30, -106, 20, 'cloak', 40);
await t.page.keyboard.press('i'); await t.frames(30); await t.shot('inventory'); await t.page.keyboard.press('Escape'); await t.frames(5);
const almaArea = 'eichenfurt.interior.shepherd_hut';
await t.g(() => window.__game.debug.state().time);
await t.tp(hildeArea.replace('weaver_house', 'shepherd_hut'), 0, 1.2, Math.PI); await t.frames(40); await t.shot('hut_in');
await t.done();
