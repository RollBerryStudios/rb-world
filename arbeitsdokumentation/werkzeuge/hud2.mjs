// HUD mit Übersichtskarte: zwei Blickrichtungen im Dorf, am Fluss, im Innenraum; Einstellung aus.
import { start } from './lib.mjs';
const [URL, OUT, TAG = 'a'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(14 * 60);
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(40);
await t.shot(`${TAG}_hud_n`);
await t.page.mouse.move(640, 300); await t.page.mouse.down({ button: 'right' }); await t.page.mouse.move(900, 300, { steps: 8 }); await t.page.mouse.up({ button: 'right' });
await t.frames(30);
await t.shot(`${TAG}_hud_turn`, { x: 880, y: 0, width: 400, height: 330 });
const info = await t.g(() => { const c = document.querySelector('.hud-mini canvas'); const r = document.querySelector('.hud-mini').getBoundingClientRect(); const q = document.querySelector('.hud-quest').getBoundingClientRect(); const tr = document.querySelector('.hud-topright').getBoundingClientRect(); return { cw: c.width, mini: [r.left, r.top, r.width, r.height], quest: [q.left, q.top, q.width, q.height], topright: [tr.left, tr.top, tr.width, tr.height] }; });
t.log('layout', JSON.stringify(info));
await t.tp('eichenfurt.exterior', 27, 78, 0);
await t.frames(30);
await t.shot(`${TAG}_hud_river`, { x: 880, y: 0, width: 400, height: 330 });
// Klick öffnet die Karte
await t.page.locator('.hud-mini').click();
await t.page.waitForTimeout(1200);
t.log('Karte offen', await t.g(() => !!document.querySelector('.map')));
await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(500);
// Einstellung aus
await t.set({ showMinimap: false });
await t.frames(4);
const off = await t.g(() => { const m = document.querySelector('.hud-mini'); const q = document.querySelector('.hud-quest').getBoundingClientRect(); return { display: getComputedStyle(m).display, questTop: q.top }; });
t.log('aus', JSON.stringify(off));
await t.set({ showMinimap: true });
await t.time(13 * 60);
if (await t.talk('berthold')) {
  await t.frames(60);
  await t.shot(`${TAG}_dialog`);
  const vis = await t.g(() => ['.hud-vitals', '.hud-mini', '.hud-time', '.hud-gold'].map((s) => [s, getComputedStyle(document.querySelector(s)).visibility]));
  t.log('im Gespräch', JSON.stringify(vis));
  await t.endDialog();
  await t.frames(20);
  await t.shot(`${TAG}_hud_inn`, { x: 880, y: 0, width: 400, height: 330 });
}
await t.done();
