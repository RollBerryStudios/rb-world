// Einzeldatei per file:// starten, Stufe setzen, Konsolenfehler und Netzanfragen zählen.
// node start_stufen.mjs <einzeldatei.html> <ultra|high|medium|low>
import { open } from './lib.mjs';
import { pathToFileURL } from 'node:url';
const q = process.argv[3], { browser, page, errors } = await open(pathToFileURL(process.argv[2]).href, { size: [960, 540] });
const net = []; page.on('request', (r) => { if (/^https?:/.test(r.url())) net.push(r.url()); });
await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 120000 });
await page.evaluate((q) => window.__game.updateSettings({ quality: q, autoQuality: false }), q);
const s = await page.evaluate(() => window.__game.debug.info().frame); await page.waitForFunction((x) => window.__game.debug.info().frame >= x, s + 4, { timeout: 120000 });
console.log(await page.evaluate(() => window.__game.version), q, 'Fehler', errors.length, 'Netz', net.length); await browser.close();
