// Köhlerei: Ort ansehen, Ruprecht ansprechen, Auftrag annehmen, Zunder (per Spielstand), Meiler entzünden, melden.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
await t.time(10 * 60);
await t.tp('eichenfurt.exterior', 108.5, 44, 0.25);
await t.frames(60);
await t.shot('site');
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch')); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
const npc = await t.g(() => window.__game.debug.npc('ruprecht'));
t.log('ruprecht', JSON.stringify(npc));
if (await t.talk('ruprecht')) {
  await t.frames(30);
  await t.shot('talk');
  await pick(/Meiler raucht nicht/); await pick(/Ich hole dir den Zunderschwamm/);
  await t.endDialog();
}
t.log('quest', JSON.stringify(await t.g(() => window.__game.debug.state().quests.q_coal)));
// Fundort: Zunder liegt im Wald?
await t.tp('eichenfurt.exterior', 108.2, 90.2, 0.8); await t.frames(20);
t.log('sel am Fundort', JSON.stringify(await t.g(() => window.__game.debug.selection())));
await t.shot('tinder');
await t.g(() => { const s = window.__game.debug.state(); s.inventory.stacks.push({ id: 'tinder', qty: 2 }); });
await t.page.keyboard.press('e'); await t.frames(40);
t.log('stage', await t.g(() => window.__game.debug.state().quests.q_coal.stage));
let used = false;
for (const [x, z] of [[118.2, 59.4], [118.4, 61.2], [120, 57.9], [121.8, 60.6]]) {
  await t.tp('eichenfurt.exterior', x, z, Math.atan2(120 - x, 60 - z)); await t.frames(5);
  const sel = await t.g(() => window.__game.debug.selection());
  t.log('sel', JSON.stringify(sel));
  if (sel && sel.id && sel.id.includes('chk.kiln') && sel.inRange) { await t.shot('kiln'); await t.page.keyboard.press('e'); used = true; break; }
}
if (used) {
  await t.page.waitForTimeout(1500);
  const btns = await t.g(() => [...document.querySelectorAll('.ui button')].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim().slice(0, 60)).filter((x) => /Zunder|Natur|Abbrechen|Versuch|\[/.test(x)));
  t.log('Knöpfe', JSON.stringify(btns));
  const w = t.page.locator('.ui button:visible', { hasText: 'Zunderschwamm' }).first();
  if (await w.count()) { await w.click(); await t.page.waitForTimeout(800); }
  await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_coal.lit'], undefined, { timeout: 60000 }).catch(() => t.log('nicht entzündet'));
  await t.frames(10);
  t.log('lit', await t.g(() => { const s = window.__game.debug.state(); return [s.world.flags['q_coal.lit'], s.quests.q_coal.stage, s.inventory.stacks.filter((x) => x.id === 'tinder').length]; }));
  for (let i = 0; i < 4; i++) { await t.page.keyboard.press('Escape'); await t.frames(3); if (!(await t.g(() => !!document.querySelector('.ui-has-modal')))) break; }
  if (await t.talk('ruprecht')) { await t.frames(10); await pick(/Der Meiler zieht wieder/); await t.frames(20); await t.shot('done'); await t.endDialog(); }
  t.log('ende', JSON.stringify(await t.g(() => { const s = window.__game.debug.state(); return [s.quests.q_coal, s.inventory.gold, s.inventory.stacks.filter((x) => x.id === 'torch')]; })));
}
// in die Hütte
await t.tp('eichenfurt.koehler_hut', 0, 1.5, Math.PI); await t.frames(30);
await t.shot('hut');
await t.done();
