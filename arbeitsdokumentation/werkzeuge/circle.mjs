// Steinkreis, Zollhaus und Kohlelieferung im Browser durchspielen.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 260) : 'kein Gespräch')); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
const q = (id) => t.g((i) => { const s = window.__game.debug.state(); const x = s.quests[i]; return x ? [x.status, x.stage, x.ending] : null; }, id);
if (await t.talk('ruprecht')) { await t.frames(10); await pick(/ganz allein am Wald/); await pick(/Was steht dort auf dem Hügel/); await pick(/Ich sehe mir die Steine an/); await t.endDialog(); }
t.log('q_circle', JSON.stringify(await q('q_circle')));
await t.tp('eichenfurt.exterior', 133, 100, Math.atan2(140 - 133, 108 - 100)); await t.frames(50);
await t.shot('circle');
await t.tp('eichenfurt.exterior', 138.6, 107.2, Math.atan2(140 - 138.6, 108 - 107.2)); await t.frames(30);
t.log('nach Ankunft', JSON.stringify(await q('q_circle')));
let used = false;
for (const [x, z] of [[138.6, 107.2], [139.2, 109.3], [141.3, 108.6], [140.4, 106.6]]) {
  await t.tp('eichenfurt.exterior', x, z, Math.atan2(140 - x, 108 - z)); await t.frames(5);
  const sel = await t.g(() => window.__game.debug.selection());
  if (sel && sel.id && sel.id.includes('chk.circle_stone') && sel.inRange) { await t.page.keyboard.press('e'); used = true; break; }
  t.log('sel', JSON.stringify(sel));
}
if (used) {
  await t.page.waitForTimeout(1500);
  const w = t.page.locator('.ui button:visible', { hasText: 'Kohlestift' }).first();
  if (await w.count()) { await w.click(); await t.page.waitForTimeout(800); }
  await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_circle.rubbed'], undefined, { timeout: 60000 }).catch(() => t.log('nicht abgerieben'));
  await t.frames(10);
  for (let i = 0; i < 4; i++) { await t.page.keyboard.press('Escape'); await t.frames(3); if (!(await t.g(() => !!document.querySelector('.ui-has-modal')))) break; }
}
t.log('nach Abreiben', JSON.stringify(await q('q_circle')));
await t.tp('eichenfurt.exterior', 137, 41, Math.atan2(141 - 137, 30 - 41)); await t.frames(50);
await t.shot('toll');
const gn = await t.g(() => window.__game.debug.npc('gundula'));
t.log('gundula', JSON.stringify(gn).slice(0, 160));
if (await t.talk('gundula')) { await t.frames(10); await pick(/Kannst du das lesen/); await t.frames(20); await t.shot('gundula'); await pick(/Ein Vertrag mit dem Wald/); await pick(/Behalte es für das Archiv/); await t.endDialog(); }
t.log('q_circle Ende', JSON.stringify(await q('q_circle')));
await t.tp('eichenfurt.tollhouse', 0.4, 0.8, Math.PI * 1.25); await t.frames(40);
await t.shot('tollin');
// Kohlelieferung: q_coal als erledigt setzen (der Auftrag selbst ist in koehler.mjs durchgespielt)
await t.time(10 * 60 + 30);
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Meiler raucht nicht/); await pick(/Ich hole dir den Zunderschwamm/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_coal.status = 'completed'; s.quests.q_coal.ending = 'default'; });
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Kann ich noch etwas für dich tun/); await pick(/ich bringe ihn zur Schmiede/); await t.endDialog(); }
t.log('q_delivery', JSON.stringify(await q('q_delivery')));
await t.time(11 * 60);
if (await t.talk('thorgrim')) { await t.frames(8); await pick(/Ruprecht schickt dir die erste Kohle/); await t.frames(10); await t.endDialog(); }
t.log('q_delivery Ende', JSON.stringify(await q('q_delivery')), 'Gold', await t.g(() => window.__game.debug.state().inventory.gold));
await t.done();
