// Bilder aus dem laufenden Spiel (Umhang im Stehen, Laufen, Anhalten; Lager der Gefährten), Ausgabe nach ./shots/.
// node spielbilder.mjs <einzeldatei.html>
import { open } from './lib.mjs';
import { pathToFileURL } from 'node:url';
const { browser, page, errors } = await open(pathToFileURL(process.argv[2]).href, { size: [1120, 630] });
const g = (f, a) => page.evaluate(f, a);
const frames = async (n) => { const s = await g(() => window.__game.debug.info().frame); await page.waitForFunction((x) => window.__game.debug.info().frame >= x, s + n, { timeout: 120000 }); };
await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 120000 });
console.log(await g(() => window.__game.version));
await g(() => window.__game.updateSettings({ quality: 'high', autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, frameLimit: 'off', textSpeed: 'instant' }));
await frames(2);
await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 60000 }); await frames(2);
await page.locator('.cr__name').first().fill('Alrik');
await page.locator('.cr__tabs button', { hasText: 'Klasse' }).first().click(); await frames(1);
await page.locator('.hero-class', { hasText: 'Waldläufer' }).first().click(); await frames(1);
await page.locator('.cr__tabs button', { hasText: 'Hintergrund' }).first().click();
const tt = page.locator('.cr__tabs button', { hasText: 'Talent' }).first();
if (await tt.count()) { await tt.click(); const o = page.locator('.hero-tpick__opt:not([disabled])').first(); if (await o.count()) await o.click(); }
await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, { timeout: 120000 });
await frames(3);
const X = 'eichenfurt.exterior', npcs = await g(() => window.__game.npcs.list ? 1 : Object.keys(window.__game.npcs)); console.log(JSON.stringify(npcs).slice(0, 400));
const shot = async (n) => { await page.screenshot({ path: `shots/sp_${n}.png` }); };
// Spielfigur mit Umhang: anziehen über den Spielstand, laufen
console.log(JSON.stringify(await g(() => { const G = window.__game, s = G.debug.state(); const inv = s.player.inventory ?? s.inventory; const out = [Object.keys(s.player).join()]; for (const id of ['cloak_red', 'sword_long']) { if (Array.isArray(inv)) inv.push({ ...(inv[0] ?? {}), id, itemId: id, item: id, qty: 1, count: 1 }); out.push(G.equip(id)); } out.push(G.unequip('head')); return out; })));
await g(() => window.__game.debug.setTime(720)); await g((a) => window.__game.debug.teleport(...a), [X, 0, 22, Math.PI]); await frames(6); await shot('stehen');
await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await frames(9); await shot('laufen'); await frames(3); await shot('laufen2'); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await frames(2); await shot('halt');
await g(() => window.__game.debug.setTime(1200)); await g((a) => window.__game.debug.teleport(...a), [X, 64.5, 41, 0]); await frames(8); await shot('lager');
if (errors.length) console.log('FEHLER', errors.slice(0, 5).join('\n'));
await browser.close();
