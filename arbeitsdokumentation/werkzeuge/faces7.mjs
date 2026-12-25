// Sieben Gefährten einzeln im Gespräch, jeweils zu einer Stunde, in der sie für sich stehen (Tageslicht).
import { start } from './lib.mjs';
const [URL, OUT, ONLY = ''] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const plan = [['thorwall', 15.5], ['yaevis', 10], ['tibba', 11], ['pelaios', 11], ['milo', 8.5], ['lionora', 16], ['allanon', 12], ['alma', 10]];
for (const [id, h] of plan) {
  if (ONLY && !ONLY.split(',').includes(id)) continue;
  await t.time(h * 60); await t.frames(25);
  const n = await t.g((i) => window.__game.debug.npc(i), id);
  // von vorn ansprechen: Standpunkt 1,5 m in Blickrichtung der Figur
  let ok = false;
  for (const dist of [1.5, 1.3]) {
    for (const da of [0, 0.6, -0.6, 1.2, -1.2, 2.4, 3.14]) {
      const a = (n.yaw ?? 0) + da;
      await t.tp(n.area, n.x + Math.sin(a) * dist, n.z + Math.cos(a) * dist, 0);
      await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]); await t.frames(4);
      const sel = await t.g(() => window.__game.debug.selection());
      if (sel && sel.id === `npc:${id}` && sel.inRange && sel.visible && !sel.blocked) { ok = true; break; }
    }
    if (ok) break;
  }
  if (!ok) { t.log('nicht ansprechbar', id); continue; }
  await t.shot('world_' + id);
  await t.page.keyboard.press('e');
  await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 60000 });
  await t.frames(35); await t.shot('talk_' + id); await t.endDialog(); await t.frames(4);
}
await t.done();
