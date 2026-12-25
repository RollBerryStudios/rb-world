// Nachprüfung der bisher ungeprüften Punkte: zweite Enden, Lesestoff, Kauf und Benutzen, Sperren, Abendplätze, Wagen.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 200) : 'kein Gespräch')); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending] : null; }, id);
const selAt = async (x, z, tx, tz) => { await t.tp('eichenfurt.exterior', x, z, Math.atan2(tx - x, tz - z)); await t.frames(6); return t.g(() => { const s = window.__game.debug.selection(); return s ? [s.id, s.inRange] : null; }); };
// 1. Vor dem Vertrag: Kreis halten und Wagen nicht verfügbar
t.log('vorher Kreis', JSON.stringify(await selAt(140, 109.9, 140, 111.3)), 'Wagen', JSON.stringify(await selAt(134.6, 37.4, 133.2, 38.6)));
await t.tp('eichenfurt.exterior', 129, 35, Math.atan2(133.2 - 129, 38.6 - 35)); await t.frames(30); await t.shot('wagon_before', { x: 340, y: 160, width: 600, height: 340 });
// 2. q_circle mit Ende „oath“ bei Ruprecht
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/ganz allein am Wald/); await pick(/Was steht dort auf dem Hügel/); await pick(/Ich sehe mir die Steine an/); await t.endDialog(); }
await t.tp('eichenfurt.exterior', 138.6, 107.2, 1); await t.frames(30);
for (const [x, z] of [[138.6, 107.2], [139.2, 109.3], [141.3, 108.6]]) { const s = await selAt(x, z, 140, 108); if (s && String(s[0]).includes('chk.circle_stone') && s[1]) { await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500); const w = t.page.locator('.ui button:visible', { hasText: 'Kohlestift' }).first(); if (await w.count()) await w.click(); await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_circle.rubbed'], undefined, { timeout: 60000 }).catch(() => {}); break; } }
for (let i = 0; i < 4; i++) { await t.page.keyboard.press('Escape'); await t.frames(3); if (!(await t.g(() => !!document.querySelector('.ui-has-modal')))) break; }
if (await t.talk('gundula')) { await t.frames(8); await pick(/Kannst du das lesen/); await pick(/Ein Vertrag mit dem Wald/); await pick(/Ich bringe es Ruprecht/); await t.endDialog(); }
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Die Steine tragen einen Vertrag/); await t.frames(10); await t.endDialog(); }
t.log('q_circle', JSON.stringify(await q('q_circle')));
// 3. q_oath mit Ende „renewed“
if (await t.talk('ilvara')) { await t.frames(8); await pick(/damit der Vertrag wieder gilt/); await pick(/Ich bringe dir Feuer, Wort und Schrift/); await t.endDialog(); }
if (await t.talk('gundula')) { await t.frames(8); await pick(/saubere Abschrift/); await t.endDialog(); }
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Meiler raucht nicht/); await pick(/Ich hole dir den Zunderschwamm/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_coal.status = 'completed'; s.quests.q_coal.ending = 'default'; });
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Der Wald verlangt Glut/); await t.endDialog(); }
if (await t.talk('aldric')) { await t.frames(8); await pick(/Hadmar hat einen Vertrag/); await t.endDialog(); }
if (await t.talk('ilvara')) { await t.frames(8); await pick(/Erneuern wir den Vertrag/); await pick(/wie Hadmar ihn schloss/); await t.frames(10); await t.endDialog(); }
t.log('q_oath', JSON.stringify(await q('q_oath')), 'Gold', await t.g(() => window.__game.debug.state().inventory.gold));
// 4. Nach dem Vertrag: Wagen da, Kreis halten verfügbar
await t.time(11 * 60); await t.frames(30);
t.log('nachher Kreis', JSON.stringify(await selAt(140, 109.9, 140, 111.3)), 'Wagen', JSON.stringify(await selAt(134.9, 37.2, 133.2, 38.6)));
await t.tp('eichenfurt.exterior', 129, 35, Math.atan2(133.2 - 129, 38.6 - 35)); await t.frames(40); await t.shot('wagon_after', { x: 340, y: 160, width: 600, height: 340 });
// 5. Kaufen und Benutzen
const before = await t.g(() => { const s = window.__game.debug.state(); return [s.inventory.gold, s.player.hp, Math.round(s.player.stamina)]; });
const buy = await t.g(() => [window.__game.buy('merchant.salt', 'smoked_sausage', 1), window.__game.buy('merchant.salt', 'rock_salt', 1), window.__game.buy('merchant.salt', 'salt_pretzel', 1)].map((r) => r.ok));
await t.g(() => { const s = window.__game.debug.state(); s.player.hp = Math.max(1, s.player.hp - 12); s.player.stamina = 20; });
const mid = await t.g(() => { const s = window.__game.debug.state(); return [s.inventory.gold, s.player.hp, Math.round(s.player.stamina)]; });
const use = await t.g(() => ['smoked_sausage', 'rock_salt', 'salt_pretzel'].map((i) => window.__game.useItem(i).ok));
await t.frames(4);
const after = await t.g(() => { const s = window.__game.debug.state(); return [s.inventory.gold, s.player.hp, Math.round(s.player.stamina)]; });
t.log('Kauf', JSON.stringify(buy), 'Benutzen', JSON.stringify(use), 'Gold/Leben/Ausdauer', JSON.stringify([before, mid, after]));
// 6. Kerbholz in der Köhlerhütte
for (const [x, z] of [[0.4, -1.7], [0.9, -1.8], [-0.1, -1.8]]) { await t.tp('eichenfurt.koehler_hut', x, z, Math.PI); await t.frames(6); const s = await t.g(() => { const s = window.__game.debug.selection(); return s ? [s.id, s.inRange] : null; }); t.log('Kerbholz', JSON.stringify(s)); if (s && String(s[0]).includes('kiln_tally')) break; }
// 7. Abendplätze
await t.time(21 * 60); await t.frames(60);
t.log('21 Uhr', JSON.stringify(await t.g(() => ['marek', 'gundula', 'ruprecht'].map((i) => { const n = window.__game.debug.npc(i); return [i, n.target, n.area.split('.').pop()]; }))));
await t.time(23 * 60); await t.frames(60);
t.log('23 Uhr', JSON.stringify(await t.g(() => ['marek', 'gundula', 'ruprecht'].map((i) => { const n = window.__game.debug.npc(i); return [i, n.target, n.activity]; }))));
await t.done();
