// 2.23: Sitzende am Feuer wenden sich dem Gesprächspartner zu (von hinten angesprochen) und drehen sich danach zurück
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
await t.time(20 * 60 + 5); await t.frames(60);
const yaw = (id) => t.g((i) => { const g = window.__game; const n = g.npcs ? g.npcs.get(i) : null; return n ? +n.yaw.toFixed(2) : null; }, id);
for (const id of ['thorwall', 'yaevis']) {
  const n = await t.g((i) => window.__game.debug.npc(i), id);
  // von außerhalb des Kreises (hinter der Figur) herantreten
  const dx = n.x - 64, dz = n.z - 45, L = Math.hypot(dx, dz);
  const px = n.x + (dx / L) * 1.4, pz = n.z + (dz / L) * 1.4;
  const y0 = await yaw(id);
  await t.tp(A, px, pz, 0); await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]); await t.frames(10);
  const sel = await t.g(() => { const s = window.__game.debug.selection(); return s && [s.id, s.inRange]; });
  await t.page.keyboard.press('e');
  const ok = await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 60000 }).then(() => true).catch(() => false);
  await t.frames(60);
  t.log(id, 'von hinten angesprochen:', JSON.stringify(sel), ok, '| Blick vorher', y0, 'im Gespräch', await yaw(id), '|', ok ? (await dlg()).text.slice(0, 60) : '');
  await t.shot(`${id}_hinten`);
  await t.endDialog(); await t.frames(20);
  t.log('  nach dem Gespräch', await yaw(id));
}
await t.done();
