import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(11 * 60);
await t.tp('eichenfurt.exterior', 131, 98, Math.atan2(140 - 131, 108 - 98)); await t.frames(50);
await t.shot('circle2', { x: 160, y: 150, width: 960, height: 420 });
await t.done();
