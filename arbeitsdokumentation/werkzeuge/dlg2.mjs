import { start } from './lib.mjs';
const [URL, OUT, TAG = 'b'] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.newGame();
for (const [npc, hour] of [['berthold', 13], ['aldric', 12], ['elinor', 11]]) {
  await t.time(hour * 60);
  if (await t.talk(npc)) { await t.frames(60); await t.shot(`${TAG}_${npc}`, { x: 0, y: 50, width: 1280, height: 350 }); await t.endDialog(); await t.frames(10); }
}
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(30);
await t.shot(`${TAG}_idle`, { x: 440, y: 230, width: 400, height: 330 });
await t.done();
