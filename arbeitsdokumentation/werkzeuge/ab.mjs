// A/B-Vergleich einer Einstellung an festen Standpunkten: je Szene zwei Bilder (aus/an) und der Bildabstand im Median.
// node ab.mjs <url> <outDir> <settingKey> [szenen,kommagetrennt]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const [URL, OUT, KEY, ONLY = ''] = process.argv.slice(2);
const only = ONLY.split(',').filter(Boolean);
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
/** Median des Bildabstands über n Bilder (ms) */
async function frameMs(n = 14) {
  return g(async (n) => {
    const info = () => window.__game.debug.info().frame;
    const ts = [];
    let last = info();
    let t = performance.now();
    while (ts.length < n) {
      await new Promise((r) => requestAnimationFrame(r));
      const f = info();
      if (f !== last) { const now = performance.now(); ts.push(now - t); t = now; last = f; }
    }
    ts.sort((a, b) => a - b);
    return ts[Math.floor(ts.length / 2)];
  }, n);
}
const shot = async (name) => { await page.screenshot({ path: join(OUT, name + '.png') }); };
async function tp(area, x, z, yaw = 0) { await g(([a, x, z, y]) => window.__game.debug.teleport(a, x, z, y), [area, x, z, yaw]); await frames(4); }
async function time(min) { await g((m) => window.__game.debug.setTime(m), min); await frames(3); }
const set = async (partial) => { await g((p) => window.__game.updateSettings(p), partial); await frames(4); };

await page.goto(URL + '?quality=high', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 400000 });
await set({ quality: 'high', autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, frameLimit: 'off', textSpeed: 'instant' });

const results = [];
async function ab(name) {
  const row = { name };
  for (const [tag, v] of [['a', false], ['b', true]]) {
    await set({ [KEY]: v });
    await frames(4);
    await shot(`${name}_${tag}`);
    row[tag] = Math.round(await frameMs());
  }
  row.delta = `${(((row.b - row.a) / row.a) * 100).toFixed(1)} %`;
  results.push(row);
  log(JSON.stringify(row));
}

if (!only.length || only.includes('menu')) await ab('00_menu');

await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 60000 });
await frames(6);
if (!only.length || only.includes('creator')) await ab('01_creator');
const tab = async (label) => { const t = page.locator('.cr__tabs button', { hasText: label }).first(); if (await t.count()) { await t.click(); await frames(2); return true; } return false; };
await tab('Klasse');
await page.locator('.hero-class', { hasText: 'Waldläufer' }).first().click();
await tab('Hintergrund');
if (await tab('Talent')) { await page.locator('.hero-tpick__opt:not([disabled])').first().click(); await frames(2); }
const input = page.locator('.cr__name').first();
if (!(await input.isVisible())) await page.locator('.cr__tabs button').first().click();
await page.locator('.cr__name').first().fill('Alrik');
await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, { timeout: 120000 });
await frames(6);

const EXT = 'eichenfurt.exterior';
const scenes = [
  ['11_market_noon', async () => { await time(12 * 60); await tp(EXT, 0, 12, Math.PI); }],
  ['12_tavern_front', async () => { await time(12 * 60); await tp(EXT, -9, -11, Math.PI); }],
  ['13_river', async () => { await time(12 * 60); await tp(EXT, 37, 30, Math.PI / 2); }],
  ['14_field', async () => { await time(12 * 60); await tp(EXT, -30, 45, 0); }],
  ['15_market_dusk', async () => { await time(19 * 60 + 30); await tp(EXT, 5, 18, 1); }],
  ['17_ruin', async () => { await time(9 * 60); await tp(EXT, 126.5, -126, Math.PI); }],
  ['20_tavern_in', async () => { await time(20 * 60); await tp('eichenfurt.tavern', 0, 2, Math.PI); }],
  ['21_temple_in', async () => { await time(11 * 60); await tp('eichenfurt.temple', 0, 3, Math.PI); }],
  ['22_smithy_in', async () => { await time(11 * 60); await tp('eichenfurt.smithy', 0, 2, Math.PI); }],
];
for (const [name, fn] of scenes) {
  if (only.length && !only.includes(name.slice(0, 2))) continue;
  try { await fn(); await frames(6); await ab(name); } catch (e) { log('FAIL', name, e.message); }
}
writeFileSync(join(OUT, 'result.json'), JSON.stringify({ key: KEY, results, errors }, null, 1));
log('errors', errors.length, errors.slice(0, 5).join(' | '));
await browser.close();
