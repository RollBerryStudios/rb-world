import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(13 * 60);
if (await t.talk('berthold')) { await t.frames(60); await t.shot('dialog', { x: 380, y: 100, width: 520, height: 300 }); await t.endDialog(); }
await t.time(12 * 60);
if (await t.talk('aldric')) { await t.frames(60); await t.shot('aldric', { x: 380, y: 100, width: 520, height: 300 }); await t.endDialog(); }
await t.done();
