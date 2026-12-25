import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.newGame();
await t.time(20 * 60);
await t.tp('eichenfurt.tavern', 0, 2, Math.PI);
await t.frames(10);
await t.shot('tavern', { x: 140, y: 150, width: 900, height: 420 });
await t.done();
