import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_allanon = { status: 'active', stage: 'watch', journal: [] }; });
await t.frames(10);
await t.tp(A, -128.6, -4.4, Math.atan2(-129.4 + 128.6, -5.6 + 4.4)); await t.frames(8);
t.log('sel', JSON.stringify(await t.g(() => window.__game.debug.selection())));
await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500);
const ui = () => t.g(() => ({ mode: window.__game.debug.mode(), btn: [...document.querySelectorAll('.ui button')].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim().slice(0, 40)).slice(0, 12), cls: [...document.querySelectorAll('.ui > *')].filter((e) => e.offsetParent !== null).map((e) => e.className).slice(0, 12) }));
t.log('nach E', JSON.stringify(await ui()));
await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_allanon.watched'], undefined, { timeout: 60000 }).catch(() => t.log('flag fehlt'));
await t.page.waitForTimeout(800);
t.log('nach Flag', JSON.stringify(await ui()));
await t.shot('after_action');
for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.frames(3); t.log('Esc', i, JSON.stringify(await ui())); }
await t.done();
