import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
await t.time(14 * 60); await t.frames(20);
const hilde = await t.g(() => window.__game.debug.npc('hilde'));
await t.tp(hilde.area, -1.2, 1.4, Math.atan2(-2.7 + 1.2, -1.6 - 1.4)); await t.frames(50); await t.shot('loom');
await t.tp(hilde.area, -3.9, 1.0, Math.atan2(-2.7 + 3.9, -1.6 - 1.0)); await t.frames(30); await t.shot('loom2');
await t.time(9 * 60 + 28); await t.frames(10);
const pos = async (id) => { const n = await t.g((i) => window.__game.debug.npc(i), id); const h = await t.g(() => document.querySelector('.hud-clock, [class*="clock"]')?.textContent ?? ''); return `${n.area.split('.').pop()} ${n.x.toFixed(1)},${n.z.toFixed(1)} ${n.activity ?? ''} ${h.slice(0, 16)}`; };
await t.tp(A, -103, 12, -0.6);
for (let i = 0; i < 14; i++) { await t.page.waitForTimeout(6000); t.log('hilde', await pos('hilde')); if (i === 5 || i === 9) await t.shot('walk' + i); }
await t.time(5 * 60 + 28); await t.frames(10);
for (let i = 0; i < 8; i++) { await t.page.waitForTimeout(6000); t.log('alma', await pos('alma')); }
await t.done();
