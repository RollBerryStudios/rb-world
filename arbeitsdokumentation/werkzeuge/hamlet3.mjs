// Weiler: Webstuhl im Innenraum, Hildes Weg zum Markt in Echtzeit, Umhang am Helden.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
await t.time(14 * 60); await t.frames(20);
const hilde = await t.g(() => window.__game.debug.npc('hilde'));
await t.tp(hilde.area, 0.4, 2.2, Math.PI + 0.9); await t.frames(50); await t.shot('loom');
await t.tp(hilde.area, 2.6, 1.6, Math.PI + 1.2); await t.frames(30); await t.shot('room');
await t.tp(hilde.area, -1.0, 0.3, Math.atan2(hilde.x + 1.0, hilde.z - 0.3)); await t.frames(10);
t.log('sel', JSON.stringify(await t.g(() => window.__game.debug.selection())));
await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500); await t.frames(30); await t.shot('talk'); await t.endDialog();
// Umhang
await t.g(() => { const s = window.__game.debug.state(); s.inventory.stacks.push({ id: 'cloak_wool', qty: 1 }); });
t.log('equip', JSON.stringify(await t.g(() => window.__game.equip('cloak_wool'))));
await t.time(11 * 60); await t.tp(A, -106, 16, 2.6); await t.frames(60); await t.shot('cloak');
// Weg zum Markt: kurz vor Aufbruch, Position verfolgen
await t.time(9 * 60 + 28); await t.frames(10);
const pos = async (id) => { const n = await t.g((i) => window.__game.debug.npc(i), id); const tm = await t.g(() => window.__game.debug.state().time); return `${n.area.split('.').pop()} ${n.x.toFixed(1)},${n.z.toFixed(1)} ${n.activity ?? ''} t=${JSON.stringify(tm).slice(0, 60)}`; };
await t.tp(A, -103, 12, -0.6);
for (let i = 0; i < 14; i++) { await t.page.waitForTimeout(6000); t.log('hilde', await pos('hilde')); if (i === 6) await t.shot('walk'); }
await t.time(5 * 60 + 28); await t.frames(10);
for (let i = 0; i < 8; i++) { await t.page.waitForTimeout(6000); t.log('alma', await pos('alma')); }
await t.done();
