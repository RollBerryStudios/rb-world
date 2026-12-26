// Gemeinsame Helfer für Analyse-Läufe (Chromium, Software-WebGL, feste Auflösung).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

export async function start(url, out, { quality = 'high', size = [1280, 720], cls = 'Waldläufer', name = 'Alrik', race = null, dpr = 1 } = {}) {
  mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
  const errors = [];
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const g = (fn, arg) => page.evaluate(fn, arg);
  const frames = async (n = 3) => {
    const s = await g(() => window.__game.debug.info().frame);
    await page.waitForFunction((x) => window.__game.debug.info().frame >= x, s + n, { timeout: 300000 });
  };
  const shot = async (n, clip) => { await page.screenshot({ path: join(out, n + '.png'), ...(clip ? { clip } : {}) }); log('shot', n); };
  const tp = async (area, x, z, yaw = 0) => { await g(([a, x, z, y]) => window.__game.debug.teleport(a, x, z, y), [area, x, z, yaw]); await frames(4); };
  const time = async (min) => { await g((m) => window.__game.debug.setTime(m), min); await frames(3); };
  const set = async (partial) => { await g((p) => window.__game.updateSettings(p), partial); await frames(4); };
  await page.goto(url + `?quality=${quality}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 400000 });
  await set({ quality, autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, frameLimit: 'off', textSpeed: 'instant' });
  const tab = async (label) => { const t = page.locator('.cr__tabs button', { hasText: label }).first(); if (await t.count()) { await t.click(); await frames(2); return true; } return false; };
  const openCreator = async () => {
    await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
    await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 60000 });
    await frames(4);
    if (race) { await page.locator('.cr__race', { hasText: race }).first().click(); await frames(3); }
  };
  const finishCreator = async () => {
    await tab('Klasse');
    await page.locator('.hero-class', { hasText: cls }).first().click();
    await tab('Hintergrund');
    if (await tab('Talent')) { const o = page.locator('.hero-tpick__opt:not([disabled])').first(); if (await o.count()) { await o.click(); await frames(2); } }
    const input = page.locator('.cr__name').first();
    if (!(await input.isVisible())) await page.locator('.cr__tabs button').first().click();
    await page.locator('.cr__name').first().fill(name);
    await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
    await page.waitForFunction(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, { timeout: 120000 });
    await frames(6);
  };
  const newGame = async () => { await openCreator(); await finishCreator(); };
  const talk = async (npc) => {
    const n = await g((id) => window.__game.debug.npc(id), npc);
    if (!n || !n.present) { log('npc fehlt', npc); return false; }
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      await tp(n.area, n.x + Math.sin(a) * 1.3, n.z + Math.cos(a) * 1.3, 0);
      await g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]);
      await frames(3);
      const sel = await g(() => window.__game.debug.selection());
      if (sel && sel.id === `npc:${npc}` && sel.inRange && sel.visible && !sel.blocked) {
        await page.keyboard.press('e');
        await page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 60000 });
        return true;
      }
    }
    log('nicht ansprechbar', npc);
    return false;
  };
  const endDialog = async () => { for (let i = 0; i < 8; i++) { if (!(await g(() => !!window.__game.debug.dialog()))) break; await page.keyboard.press('Escape'); await frames(2); } };
  const done = async () => { log('errors', errors.length, errors.slice(0, 6).join(' | ')); await browser.close(); };
  return { page, g, frames, shot, tp, time, set, tab, openCreator, finishCreator, newGame, talk, endDialog, log, errors, done };
}
