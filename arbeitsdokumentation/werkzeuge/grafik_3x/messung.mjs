// Bildzeit (Software-Rendering), Aufrufe und Dreiecke in zwölf Szenen; taugt nur zum Vergleich zweier Fassungen.
// node messung.mjs <einzeldatei.html> <high|medium|low>      Bilder je Szene über N=… (Standard 16, zuletzt 9)
// Vergleich: alte und neue Datei je Stufe nacheinander messen und alles in eine Datei leiten, danach messung_tabelle.py.
import { open } from './lib.mjs';
import { pathToFileURL } from 'node:url';
const [file, q = 'high'] = process.argv.slice(2);
const t0 = Date.now();
const { browser, page, errors } = await open(pathToFileURL(file).href, { size: [960, 540] });
const net = []; page.on('request', (r) => { if (/^https?:/.test(r.url())) net.push(r.url()); });
const g = (f, a) => page.evaluate(f, a);
const frames = async (n) => { const s = await g(() => window.__game.debug.info().frame); await page.waitForFunction((x) => window.__game.debug.info().frame >= x, s + n, { timeout: 120000 }); };
await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 120000 });
const menu = Date.now() - t0; const ver = await g(() => window.__game.version);
await g((q) => window.__game.updateSettings({ quality: q, autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, frameLimit: 'off', textSpeed: 'instant' }), q);
await frames(2);
await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 60000 }); await frames(2);
await page.locator('.cr__tabs button', { hasText: 'Klasse' }).first().click(); await frames(1);
await page.locator('.hero-class', { hasText: 'Waldläufer' }).first().click(); await frames(1);
await page.locator('.cr__tabs button', { hasText: 'Hintergrund' }).first().click();
const tt = page.locator('.cr__tabs button', { hasText: 'Talent' }).first();
if (await tt.count()) { await tt.click(); const o = page.locator('.hero-tpick__opt:not([disabled])').first(); if (await o.count()) await o.click(); }
if (!(await page.locator('.cr__name').first().isVisible())) await page.locator('.cr__tabs button').first().click();
await page.locator('.cr__name').first().fill('Alrik');
const t1 = Date.now(); await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, { timeout: 120000 });
const start = Date.now() - t1; await frames(3);
const X = 'eichenfurt.exterior', out = [];
for (const [n, m, ...a] of [['Markt', 720, X, 0, 12, Math.PI], ['Gasse', 1000, X, -9, -11, Math.PI], ['Tempel', 660, X, 8, -32, 2.95], ['Wald', 540, X, 126.5, -126, Math.PI], ['Taverne', 1200, 'eichenfurt.tavern', 0, 2, Math.PI], 
  ["Laden",720,"eichenfurt.store",0,2.4,3.14159],
  ["Schmiede",1200,"eichenfurt.smithy",0,3,3.14159],
  ["Kräuterhütte",720,"eichenfurt.herbalist",0,2.4,3.14159],
  ["Tempelraum",660,"eichenfurt.temple",0,6,3.14159],
  ["Stollen",660,"eichenfurt.mine",-6,19,3.14159],
  ["Stollen2",660,"eichenfurt.mine",2,2.4,1.57],
  ["Gruft",660,"eichenfurt.crypt",0,3,3.14159]]) {
  await g((m) => window.__game.debug.setTime(m), m); await g((a) => window.__game.debug.teleport(...a), a); await frames(6);
  // jedes Bild ein Pixel zurücklesen: erzwingt, dass der Grafikteil fertig ist
  const [ms, js] = await g(async (n) => { const gl = window.__game.graphics.renderer.getContext(); const px = new Uint8Array(4); const loop = () => new Promise((r) => requestAnimationFrame(r)); const sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; for (let i = 0; i < 3; i++) { await loop(); sync(); } const v = []; for (let i = 0; i < n; i++) { const t = performance.now(); await loop(); sync(); v.push(performance.now() - t); } v.sort((a, b) => a - b); return [v[n >> 1], v[0]]; }, +(process.env.N || 16));
  const i = await g(() => { const r = window.__game.debug.info(); return [r.calls, r.triangles]; });
  out.push(`${n}: ${ms.toFixed(0)} ms (kleinster ${js.toFixed(0)}), ${i[0]} Aufrufe, ${(i[1] / 1000).toFixed(0)}k Dreiecke`);
}
console.log(ver, q, `Menü ${(menu / 1000).toFixed(1)} s, Spielstart ${(start / 1000).toFixed(1)} s, Fehler ${errors.length}, Netz ${net.length}`); console.log('  ' + out.join('\n  ')); if (errors.length) console.log(errors.slice(0, 3).join('\n'));
await browser.close();
