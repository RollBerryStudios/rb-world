import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_yaevis = { status: 'active', stage: 'snare', journal: [] }; s.world.flags['yaevis.fyra_missing'] = true; s.world.flags['q_yaevis.track1'] = true; s.world.flags['q_yaevis.track2'] = true; });
await t.time(12 * 60); await t.frames(20);
await t.tp(A, 58.6, 85.6, Math.atan2(56 - 58.6, 88 - 85.6)); await t.frames(50); await t.shot('snare_before');
await t.tp(A, 57.0, 87.1, Math.atan2(56 - 57.0, 88 - 87.1)); await t.frames(8);
t.log('sel', JSON.stringify(await t.g(() => window.__game.debug.selection())));
await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500);
const ui = () => t.g(() => ({ btn: [...document.querySelectorAll('.ui button')].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim().slice(0, 40)).slice(0, 14), notes: (document.querySelector('.ui-notes')?.textContent ?? '').slice(0, 200), layers: (document.querySelector('.ui-layers')?.textContent ?? '').slice(0, 300) }));
t.log('nach E', JSON.stringify(await ui()));
const b = t.page.locator('.ui button:visible', { hasText: 'Erst hinsetzen' }).first();
t.log('Knopf da', await b.count());
if (await b.count()) { await b.click(); }
for (let i = 0; i < 8; i++) { await t.page.waitForTimeout(4000); t.log(i, JSON.stringify(await ui()).slice(0, 420), 'freed', await t.g(() => !!window.__game.debug.state().world.flags['q_yaevis.freed']), 'checks', JSON.stringify(await t.g(() => window.__game.debug.state().world.checks ?? {})).slice(0, 120)); }
await t.tp(A, 58.6, 85.6, Math.atan2(56 - 58.6, 88 - 85.6)); await t.frames(40); await t.shot('snare_after');
await t.done();
