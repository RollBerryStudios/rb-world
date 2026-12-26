// Gesprächsbilder: Schärfentiefe an/aus (gleiche Einstellung), innen und außen.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const [URL, OUT] = process.argv.slice(2);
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
async function tp(area, x, z, yaw = 0) { await g(([a, x, z, y]) => window.__game.debug.teleport(a, x, z, y), [area, x, z, yaw]); await frames(4); }
async function time(min) { await g((m) => window.__game.debug.setTime(m), min); await frames(3); }
const set = async (partial) => { await g((p) => window.__game.updateSettings(p), partial); await frames(4); };
await page.goto(URL + '?quality=high', { waitUntil: 'load' });
await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 400000 });
await set({ quality: 'high', autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, frameLimit: 'off', textSpeed: 'instant' });
await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 60000 });
await frames(4);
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

async function talk(npc, name) {
  const n = await g((id) => window.__game.debug.npc(id), npc);
  log(npc, JSON.stringify(n));
  if (!n || !n.present) return;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    await tp(n.area, n.x + Math.sin(a) * 1.3, n.z + Math.cos(a) * 1.3, 0);
    await g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]);
    await frames(3);
    const sel = await g(() => window.__game.debug.selection());
    if (sel && sel.id === `npc:${npc}` && sel.inRange && sel.visible && !sel.blocked) {
      await page.keyboard.press('e');
      await page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 60000 });
      await frames(45);
      const st = await g(() => { const p = window.__game['graphics'].post; return { dof: p.dof, dofFrames: p.dofFrames, aoFrames: p.aoFrames, focus: p['focusDist'], k: p['focusK'] }; });
      log('post', JSON.stringify(st));
      await shot(`${name}_b`);
      await g(() => { window.__game['graphics'].post['dofProfile'] = false; });
      await frames(3);
      await shot(`${name}_a`);
      await g(() => { window.__game['graphics'].post['dofProfile'] = true; });
      for (let i = 0; i < 6; i++) { const blocked = await g(() => !!window.__game.debug.dialog()); if (!blocked) break; await page.keyboard.press('Escape'); await frames(2); }
      await frames(20);
      return;
    }
  }
  log('not reachable', npc);
}
await time(13 * 60);
await talk('berthold', 'dlg_berthold');
await time(12 * 60);
await talk('aldric', 'dlg_aldric');
log('errors', errors.length, errors.slice(0, 5).join(' | '));
await browser.close();
