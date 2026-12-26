// Standard: echte Grafikkarte über das installierte Chrome bzw. Edge (RB_KANAL); RB_SOFTWARE=1 rechnet alles in Software.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
export async function open(url, { size = [1280, 720], dpr = 1 } = {}) {
  const browser = await chromium.launch(process.env.RB_SOFTWARE ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] } : { channel: process.env.RB_KANAL || 'chrome', args: ['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PE ' + e.message + '\n' + (e.stack || '').slice(0, 600)));
  await page.goto(url, { waitUntil: 'load' });
  return { browser, page, errors };
}
