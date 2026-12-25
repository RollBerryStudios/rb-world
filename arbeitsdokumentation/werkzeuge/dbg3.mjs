import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const cam = () => t.g(() => { const i = window.__game.debug.info(); const c = window.__game.debug.camera ? window.__game.debug.camera() : null; return JSON.stringify(c ?? { keys: Object.keys(i).slice(0, 30) }).slice(0, 300); });
t.log('cam0', await cam());
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_allanon = { status: 'active', stage: 'watch', journal: [] }; });
await t.tp(A, -128.6, -4.4, Math.atan2(-129.4 + 128.6, -5.6 + 4.4)); await t.frames(30); await t.shot('a_before');
await t.page.keyboard.press('e');
await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_allanon.watched'], undefined, { timeout: 200000 }).catch(() => t.log('flag fehlt'));
await t.frames(20); await t.shot('b_after'); t.log('cam1', await cam());
await t.tp(A, -110, 0, 1.2); await t.frames(40); await t.shot('c_moved'); t.log('cam2', await cam());
// Gespräch und danach
if (await t.talk('allanon')) { await t.frames(20); await t.endDialog(); await t.frames(30); await t.shot('d_after_talk'); }
await t.tp(A, -100, 0, 1.2); await t.frames(40); await t.shot('e_moved2');
await t.done();
