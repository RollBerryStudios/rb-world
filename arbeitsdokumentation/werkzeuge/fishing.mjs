import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.newGame();
await t.g(() => { const s = window.__game.debug.state(); s.inventory.stacks.push({ id: 'fishing_rod', qty: 1 }); });
const EXT = 'eichenfurt.exterior';
const count = (id) => t.g((id) => window.__game.debug.state().inventory.stacks.filter((x) => x.id === id).reduce((a, b) => a + b.qty, 0), id);
for (const [name, x, z, hour, fish] of [['pier', 27.4, 80.2, 6, 'fish_trout'], ['bridge', 39.2, 12.2, 9, 'fish_crayfish'], ['reeds', 38.0, 31.5, 12, 'fish_pike']]) {
  await t.time(hour * 60);
  let ok = false;
  for (const dx of [-1.3, -1.0, -1.6]) {
    await t.tp(EXT, x + dx, z, Math.PI / 2);
    await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [x, z]);
    await t.frames(4);
    const sel = await t.g(() => window.__game.debug.selection());
    const p = await t.g(() => window.__game.debug.player());
    t.log(name, 'player y', p.y.toFixed(2), 'sel', JSON.stringify(sel));
    if (sel && sel.id === `special:fish.${name}` && sel.inRange && sel.visible) { ok = true; break; }
  }
  await t.shot(`spot_${name}`);
  if (ok) {
    await t.page.keyboard.press('e');
    await t.page.waitForFunction((id) => window.__game.debug.state().inventory.stacks.some((x) => x.id === id), fish, { timeout: 90000 }).catch(() => t.log('kein Fang', name));
    t.log(name, 'gefangen', fish, await count(fish));
  }
}
await t.frames(6);
await t.shot('after_catch');
await t.done();
