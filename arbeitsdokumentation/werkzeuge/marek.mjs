// Folgen des Vertrags: Marek erscheint, Handel öffnet sich; Kreis halten einmal am Tag.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN'); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
t.log('Marek vorher', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('marek'); return n ? n.present : null; })));
// Vertrag per Spielstand als erneuert setzen (der Auftrag selbst ist in oath.mjs durchgespielt)
await t.g(() => { window.__game.debug.state().world.flags['gundula.translated'] = true; });
await t.time(10 * 60 + 5); await t.frames(20);
if (await t.talk('ilvara')) { await t.frames(8); await pick(/damit der Vertrag wieder gilt/); await pick(/Ich bringe dir Feuer, Wort und Schrift/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_oath.status = 'completed'; s.quests.q_oath.ending = 'renewed'; s.world.flags['ilvara.oath_done'] = true; });
await t.time(10 * 60 + 20); await t.frames(30);
t.log('Marek nachher', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('marek'); return n ? [n.present, n.area, Math.round(n.x), Math.round(n.z)] : null; })));
if (await t.talk('marek')) { await t.frames(30); await t.shot('marek'); await pick(/was du geladen hast/); await t.page.waitForTimeout(2000); await t.shot('trade'); t.log('Handel offen', await t.g(() => !!document.querySelector('.trd'))); const buy = await t.g(() => ['smoked_sausage', 'rock_salt', 'salt_pretzel'].map((i) => { const r = window.__game.buy('merchant.salt', i, 1); return [i, r.ok, r.message || r.reason || '']; })); t.log('Kauf', JSON.stringify(buy)); const sell = await t.g(() => { const r = window.__game.sell('merchant.salt', 'bread', 1); return [r.ok, r.message || r.reason || '']; }); t.log('Verkauf Brot', JSON.stringify(sell)); for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(500); } await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.player.hp = Math.max(1, s.player.hp - 12); s.player.stamina = 20; });
const b4 = await t.g(() => { const s = window.__game.debug.state(); return [s.inventory.gold, s.player.hp, Math.round(s.player.stamina)]; });
const use = await t.g(() => ['smoked_sausage', 'rock_salt', 'salt_pretzel'].map((i) => { const r = window.__game.useItem(i); return [i, r.ok, r.message || r.reason || '']; }));
await t.frames(4);
t.log('Benutzen', JSON.stringify(use), JSON.stringify([b4, await t.g(() => { const s = window.__game.debug.state(); return [s.inventory.gold, s.player.hp, Math.round(s.player.stamina)]; })]));
// Kreis halten
let used = false;
for (const [x, z] of [[140, 109.9], [139.2, 110.6], [140.9, 110.4], [140, 112.4]]) {
  await t.tp('eichenfurt.exterior', x, z, Math.atan2(140 - x, 111.3 - z)); await t.frames(5);
  const sel = await t.g(() => window.__game.debug.selection());
  t.log('sel', JSON.stringify(sel).slice(0, 150));
  if (sel && sel.id && sel.id.includes('chk.circle_tend') && sel.inRange) { await t.page.keyboard.press('e'); used = true; break; }
}
if (used) {
  await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['daily.circle_tended'], undefined, { timeout: 60000 }).catch(() => t.log('nicht gepflegt'));
  await t.frames(10);
  t.log('gepflegt', await t.g(() => !!window.__game.debug.state().world.flags['daily.circle_tended']));
}
await t.done();
