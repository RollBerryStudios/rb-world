// Heldenvorschau: HUD-Medaillon, Inventar (vor/nach Ablegen des Umhangs), Heldenbogen, Gespräch.
import { start } from './lib.mjs';
const [URL, OUT, TAG = 'a', Q = 'high'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer', quality: Q });
await t.newGame();
await t.time(14 * 60);
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(20);
await t.shot(`${TAG}_hud`, { x: 0, y: 0, width: 330, height: 160 });
await t.page.keyboard.press('i'); await t.page.waitForTimeout(1500);
await t.shot(`${TAG}_inv`, { x: 30, y: 90, width: 330, height: 540 });
// Umhang ablegen: Vorschau folgt
await t.page.locator('.inv__slot--cloak').click(); await t.page.waitForTimeout(1800);
await t.shot(`${TAG}_inv2`, { x: 30, y: 90, width: 330, height: 540 });
const info = await t.g(() => { const c = document.querySelector('.inv__portrait'); const f = document.querySelector('.inv__figure').getBoundingClientRect(); return { canvas: c ? [c.width, c.height] : null, fig: [Math.round(f.width), Math.round(f.height)], cloak: window.__game.debug.state().inventory.equipment.cloak ?? null }; });
t.log('inventar', JSON.stringify(info));
await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(700);
await t.page.keyboard.press('c'); await t.page.waitForTimeout(1500);
await t.shot(`${TAG}_sheet`);
await t.page.locator('button:visible', { hasText: 'Ausrüstung' }).first().click(); await t.page.waitForTimeout(900);
await t.shot(`${TAG}_gear`);
await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(700);
await t.frames(10);
await t.shot(`${TAG}_world`, { x: 380, y: 200, width: 520, height: 380 });
await t.time(13 * 60);
if (await t.talk('berthold')) { await t.frames(60); await t.shot(`${TAG}_dialog`); await t.endDialog(); }
await t.done();
