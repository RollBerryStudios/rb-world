import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch')); if (o) { await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); } return !!o; };
const where = async (id) => { const n = await t.g((i) => window.__game.debug.npc(i), id); return n ? `${n.area.split('.').pop()} ${n.x.toFixed(1)},${n.z.toFixed(1)} ${n.activity ?? ''} present=${n.present}` : 'null'; };
for (const [h, name] of [[3, '03'], [6.6, '0636'], [8, '08'], [11, '11'], [15, '15'], [19, '19'], [23, '23']]) { await t.time(h * 60); await t.frames(25); t.log(name, 'brakk', await where('brakk'), '| alma', await where('alma')); }
await t.time(8 * 60); await t.frames(20);
await t.tp(A, -104.5, 24.5, Math.atan2(-109.5 + 104.5, 30 - 24.5)); await t.frames(50); await t.shot('linden');
if (await t.talk('brakk')) {
  await t.frames(25); await t.shot('talk');
  await pick(/Weststraße/); await t.frames(10); await t.shot('news'); t.log('Text', (await t.g(() => window.__game.debug.dialog().text)).slice(0, 110));
  await pick(/etwas anderes/); await pick(/Südforst/); t.log('Text', (await t.g(() => window.__game.debug.dialog().text)).slice(0, 110));
  await pick(/etwas anderes/); await pick(/Hohensteiner/); t.log('Text', (await t.g(() => window.__game.debug.dialog().text)).slice(0, 110));
  await pick(/etwas anderes/); await pick(/Kiepe hast/); await t.page.waitForTimeout(2000); await t.frames(10); await t.shot('trade');
  const gold0 = await t.g(() => window.__game.debug.state().player.gold);
  t.log('Kauf', JSON.stringify(await t.g(() => window.__game.buy('merchant.pedlar', 'salt_pretzel', 1))), gold0, '→', await t.g(() => window.__game.debug.state().player.gold));
  await t.page.keyboard.press('Escape'); await t.frames(5); await t.endDialog();
}
await t.time(11 * 60); await t.frames(30);
const b = await t.g(() => window.__game.debug.npc('brakk'));
await t.tp(A, b.x + 3, b.z + 4, Math.atan2(-3, -4)); await t.frames(50); await t.shot('market');
// Alma wandert bei der Herde
await t.time(14 * 60); await t.frames(10); await t.tp(A, -105.5, 37, 0.1);
for (let i = 0; i < 6; i++) { await t.page.waitForTimeout(7000); t.log('alma', await where('alma')); }
await t.shot('alma_wander');
await t.done();
