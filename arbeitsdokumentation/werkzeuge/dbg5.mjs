import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const cam = async (tag) => t.log(tag, await t.g(() => { const c = window.__game.cam; const p = window.__game.player.position; return JSON.stringify({ target: +c.targetDistance.toFixed(2), dist: +c.distance.toFixed(2), ceil: c.ceiling, bounds: !!c.bounds, y: +p.y.toFixed(2) }); }));
await t.time(12 * 60); await t.frames(10);
const at = (a, r) => [64 + Math.sin(a) * r, 45 + Math.cos(a) * r];
for (const a of [0.24, 1.74, 4.51]) { const [x, z] = at(a, 9.9); const [sx, sz] = at(a, 11.0); await t.tp(A, sx, sz, Math.atan2(x - sx, z - sz)); await t.frames(20); await cam('Hering ' + a); }
await t.tp(A, 60, 40, 0.3); await t.frames(20); await cam('Lager 60,40');
await t.tp(A, 30.5, 5.5, Math.atan2(34.5 - 30.5, 2 - 5.5)); await t.frames(20); await cam('Brücke');
await t.tp(A, 57.6, 86.6, 2.3); await t.frames(20); await cam('Schlinge');
// Stufenaufstieg bereit?
await t.g(() => { const s = window.__game.debug.state(); s.player.xp = 600; });
await t.frames(30); await cam('mit 600 EP');
await t.tp(A, 60, 40, 0.3); await t.frames(30); await cam('Lager, Aufstieg bereit'); await t.shot('levelready');
await t.done();
