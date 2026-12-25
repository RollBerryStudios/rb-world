// Übersichtskarte über die Einstellungen abschalten: verschwindet, Auftrag rückt hoch, Wahl wird gespeichert.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(900);
await t.page.locator('button:visible', { hasText: 'Einstellungen' }).first().click(); await t.page.waitForTimeout(1200);
const row = t.page.locator('text=Übersichtskarte anzeigen').first();
await row.scrollIntoViewIfNeeded(); await t.page.waitForTimeout(400);
await t.shot('settings_anzeige');
const bb = await row.boundingBox(); await t.page.mouse.click(590, bb.y + bb.height / 2); await t.page.waitForTimeout(600);
for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(500); if (await t.g(() => !document.querySelector('.ui-has-modal'))) break; }
await t.frames(6);
const off = await t.g(() => ({ display: getComputedStyle(document.querySelector('.hud-mini')).display, questTop: document.querySelector('.hud-quest').getBoundingClientRect().top, stored: JSON.parse(localStorage.getItem('eichenfurt.settings') || '{}').showMinimap, mode: window.__game.debug.mode() }));
t.log('aus', JSON.stringify(off));
await t.shot('hud_ohne', { x: 880, y: 0, width: 400, height: 330 });
await t.done();
