// Symbole im Inventar, „Kreis halten“ vor/nach dem Vertrag und am Folgetag, Auftrag „Salz für das Tal“.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 200) : 'kein Gespräch')); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
const selAt = async (x, z, tx, tz) => { await t.tp('eichenfurt.exterior', x, z, Math.atan2(tx - x, tz - z)); await t.frames(6); return t.g(() => { const s = window.__game.debug.selection(); return s ? [s.id, s.inRange] : null; }); };
// Symbole
await t.g(() => { const s = window.__game.debug.state(); for (const id of ['rock_salt', 'salt_pretzel', 'smoked_sausage', 'tinder', 'charcoal_stick', 'stone_rubbing', 'council_seal', 'ember_pot', 'amulet_leaf', 'fish_trout', 'herb_moonwort', 'gem_amber']) s.inventory.stacks.push({ id, qty: 1 }); });
await t.page.keyboard.press('i'); await t.page.waitForTimeout(1500);
await t.shot('icons', { x: 350, y: 280, width: 580, height: 220 });
await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(600);
// Kreis halten vor dem Vertrag
t.log('Kreis vor Vertrag', JSON.stringify(await selAt(140, 109.9, 140, 111.3)));
// Vertrag per Spielstand erneuern
await t.g(() => { window.__game.debug.state().world.flags['gundula.translated'] = true; });
await t.time(10 * 60 + 5); await t.frames(20);
if (await t.talk('ilvara')) { await t.frames(8); await pick(/damit der Vertrag wieder gilt/); await pick(/Ich bringe dir Feuer, Wort und Schrift/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_oath.status = 'completed'; s.quests.q_oath.ending = 'renewed'; s.world.flags['ilvara.oath_done'] = true; });
await t.time(10 * 60 + 20); await t.frames(30);
// Salz für das Tal
if (await t.talk('marek')) { await t.frames(8); await pick(/nächsten Wagen ins Tal/); await pick(/Ich frage im Dorf nach/); await pick(/geladen hast/); await t.page.waitForTimeout(1500); t.log('Preis vorher', JSON.stringify(await t.g(() => { const r = window.__game.buy('merchant.salt', 'rock_salt', 1); return r.message; }))); for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(400); } await t.endDialog(); }
for (const [npc, re] of [['thorgrim', /was die Schmiede an Salz braucht/], ['mirella', /was die Kräuterstube an Salz braucht/], ['elinor', /was der Tempel an Salz braucht/]]) { if (await t.talk(npc)) { await t.frames(8); await pick(re); await t.frames(6); await t.endDialog(); } }
t.log('Stufe', JSON.stringify(await t.g(() => { const x = window.__game.debug.state().quests.q_salt; return [x.status, x.stage]; })));
if (await t.talk('marek')) { await t.frames(8); await pick(/Bestellungen aus dem Dorf/); await t.frames(10); await pick(/anderes/); await pick(/geladen hast/); await t.page.waitForTimeout(1500); t.log('Preis nachher', JSON.stringify(await t.g(() => { const r = window.__game.buy('merchant.salt', 'rock_salt', 1); return r.message; }))); for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(400); } await t.endDialog(); }
t.log('Ende', JSON.stringify(await t.g(() => { const x = window.__game.debug.state().quests.q_salt; return [x.status, x.ending]; })));
// Kreis halten: heute, dann am Folgetag
const s1 = await selAt(140, 109.9, 140, 111.3);
t.log('Kreis nach Vertrag', JSON.stringify(s1));
if (s1 && String(s1[0]).includes('circle_tend')) { await t.page.keyboard.press('e'); await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['daily.circle_tended'], undefined, { timeout: 60000 }).catch(() => {}); await t.frames(10); }
for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.frames(3); }
const day0 = await t.g(() => window.__game.debug.state().world.day);
await t.time(23 * 60 + 58);
await t.page.waitForFunction((d) => window.__game.debug.state().world.day > d, day0, { timeout: 150000 }).catch(() => t.log('Tag nicht gewechselt'));
await t.frames(10);
t.log('Folgetag', JSON.stringify(await t.g(() => { const s = window.__game.debug.state(); return [s.world.day, !!s.world.flags['daily.circle_tended']]; })), JSON.stringify(await selAt(140, 109.9, 140, 111.3)));
await t.done();
