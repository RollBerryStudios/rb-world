// Analyse-Screenshots: startet das gebaute Spiel in Chromium (Software-WebGL) auf Stufe "Hoch" mit fester Auflösung.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const URL = process.argv[2];
const OUT = process.argv[3];
const ONLY = (process.argv[4] || '').split(',').filter(Boolean);
mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
const errors = [];

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const g = (fn, arg) => page.evaluate(fn, arg);
async function frames(n = 3) {
  const s = await g(() => window.__game.debug.info().frame);
  await page.waitForFunction((x) => window.__game.debug.info().frame >= x, s + n, { timeout: 300000 });
}
const shot = async (name) => { await page.screenshot({ path: join(OUT, name + '.png') }); log('shot', name); };
const want = (n) => !ONLY.length || ONLY.includes(n);
async function tp(area, x, z, yaw = 0) { await g(([a, x, z, y]) => window.__game.debug.teleport(a, x, z, y), [area, x, z, yaw]); await frames(4); }
async function time(min) { await g((m) => window.__game.debug.setTime(m), min); await frames(3); }

const tLoad = Date.now();
await page.goto(URL + '?quality=high', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 400000 });
log('menu ready after', ((Date.now() - tLoad) / 1000).toFixed(1), 's');
await g(() => window.__game.updateSettings({ quality: 'high', autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, frameLimit: 'free', textSpeed: 'instant' }));
await frames(6);
if (want('menu')) await shot('01_menu');

// Heldenerschaffung
await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 60000 });
await frames(6);
if (want('creator')) await shot('02_creator');
const tabs = page.locator('.cr__tabs button');
const ok = async (label) => { const t = page.locator('.cr__tabs button', { hasText: label }).first(); if (await t.count()) { await t.click(); await frames(2); return true; } return false; };
await ok('Klasse');
await page.locator('.hero-class', { hasText: 'Waldläufer' }).first().click();
await frames(3);
if (want('creator')) await shot('03_creator_class');
await ok('Hintergrund');
if (await ok('Talent')) { await page.locator('.hero-tpick__opt:not([disabled])').first().click(); await frames(2); }
const input = page.locator('.cr__name').first();
if (!(await input.isVisible())) await tabs.first().click();
await page.locator('.cr__name').first().fill('Alrik');
await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, { timeout: 120000 });
await frames(6);
log('playing');

const EXT = 'eichenfurt.exterior';
const scenes = [
  ['10_start', async () => { await time(10 * 60); }],
  ['11_market_noon', async () => { await time(12 * 60); await tp(EXT, 0, 12, Math.PI); }],
  ['12_tavern_front', async () => { await tp(EXT, -9, -11, Math.PI); }],
  ['13_river', async () => { await tp(EXT, 37, 30, Math.PI / 2); }],
  ['14_field', async () => { await tp(EXT, -30, 45, 0); }],
  ['15_market_dusk', async () => { await time(19 * 60 + 30); await tp(EXT, 5, 18, 1); }],
  ['16_market_night', async () => { await time(23 * 60); await tp(EXT, 0, 20, 0); }],
  ['17_forest', async () => { await time(9 * 60); await tp(EXT, 126.5, -126, Math.PI); }],
  ['20_tavern_in', async () => { await time(20 * 60); await tp('eichenfurt.tavern', 0, 2, Math.PI); }],
  ['21_temple_in', async () => { await time(11 * 60); await tp('eichenfurt.temple', 0, 3, Math.PI); }],
  ['22_crypt', async () => { await tp('eichenfurt.crypt', 0, 3, Math.PI); }],
  ['23_mine', async () => { await tp('eichenfurt.mine', 0, 0, 0); }],
];
for (const [name, fn] of scenes) {
  if (!want(name.slice(0, 2)) && ONLY.length && !ONLY.includes('scenes')) continue;
  try { await fn(); await frames(6); await shot(name); const i = await g(() => { const r = window.__game.debug.info(); return { calls: r.calls, tris: r.triangles }; }); log(name, JSON.stringify(i)); }
  catch (e) { log('FAIL', name, e.message); }
}

// Gespräch mit Berthold (filmische Kamera, feine Figurenstufe)
try {
  await time(13 * 60);
  const n = await g(() => window.__game.debug.npc('berthold'));
  log('berthold', JSON.stringify(n));
  let opened = false;
  for (let k = 0; k < 8 && !opened; k++) {
    const a = (k * Math.PI) / 4;
    await tp(n.area, n.x + Math.sin(a) * 1.3, n.z + Math.cos(a) * 1.3, 0);
    await g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]);
    await frames(3);
    const sel = await g(() => window.__game.debug.selection());
    if (sel && sel.id === 'npc:berthold' && sel.inRange && sel.visible && !sel.blocked) {
      await page.keyboard.press('e');
      await page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 60000 });
      opened = true;
    }
  }
  if (opened) { await frames(40); await shot('30_dialog'); }
  else log('dialog not opened');
} catch (e) { log('FAIL dialog', e.message); }

log('errors', errors.length, errors.slice(0, 5).join(' | '));
await browser.close();
