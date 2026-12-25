import { start } from './lib.mjs';
const [URL, OUT, TAG = 'b'] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.newGame();
await t.time(14 * 60);
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(4);
const t0 = Date.now();
await t.page.keyboard.press('m');
await t.page.waitForTimeout(2500);
t.log('Karte offen nach', Date.now() - t0, 'ms');
await t.shot(`${TAG}_map`);
// hineinzoomen
await t.page.mouse.move(620, 300);
for (let i = 0; i < 4; i++) { await t.page.mouse.wheel(0, -300); await t.page.waitForTimeout(250); }
await t.page.waitForTimeout(800);
await t.shot(`${TAG}_map_zoom`);
await t.done();
