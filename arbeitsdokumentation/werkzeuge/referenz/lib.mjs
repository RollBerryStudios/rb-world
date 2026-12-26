// Spiel auf der echten Grafikkarte öffnen, starten und an feste Orte stellen (für Referenzbilder und Messung).
// Playwright: im eigenen node_modules oder über RB_PLAYWRIGHT=<Ordner mit package.json, dessen node_modules Playwright enthält>.
// RB_KANAL=chrome|msedge|chromium (Standard chrome), RB_GRAFIK=software für SwiftShader (nur ohne Grafikkarte sinnvoll).
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function playwright() {
  const from = [import.meta.url];
  if (process.env.RB_PLAYWRIGHT) from.unshift(pathToFileURL(join(resolve(process.env.RB_PLAYWRIGHT), 'package.json')).href);
  for (const f of from) { try { return createRequire(f)('playwright'); } catch { /* nächster Ort */ } }
  console.error('Playwright fehlt: npm i -D playwright oder RB_PLAYWRIGHT=<Ordner> setzen.');
  process.exit(2);
}

export const X = 'eichenfurt.exterior';

/** @param uncapped ohne Bildratengrenze (Messung) @param quality gleich auf dieser Stufe starten (Texturgrößen und Boden hängen daran) */
export async function open(target, { size = [1920, 1080], uncapped = false, quality = '' } = {}) {
  const soft = process.env.RB_GRAFIK === 'software';
  const args = soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
  if (uncapped) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
  const browser = await playwright().chromium.launch({ channel: process.env.RB_KANAL || 'chrome', headless: true, args: [...args, '--mute-audio'] });
  const page = await (await browser.newContext({ viewport: { width: size[0], height: size[1] } })).newPage();
  const errors = [], net = [], own = /^https?:/.test(target) ? new URL(target).origin : null;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PE ' + e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !(own && r.url().startsWith(own))) net.push(r.url()); });
  // fester Zufall: gleiche Vögel, Funken und Blinzelzeiten in jedem Lauf
  await page.addInitScript(() => { let s = 20331; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  const href = new URL(own ? target : pathToFileURL(resolve(target)).href);
  if (quality) href.searchParams.set('quality', quality);
  await page.goto(href.href);
  await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 60000 });
  const g = (f, a) => page.evaluate(f, a);
  const card = await g(() => { const gl = window.__game.graphics.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); });
  return { browser, page, g, errors, net, card, version: await g(() => window.__game.version), kanal: browser.version() };
}

export const setQuality = (s, quality, extra = {}) => s.g(([quality, extra]) => window.__game.updateSettings({ quality, autoQuality: false, adaptiveResolution: false, renderScale: 1, pauseOnBlur: false, showHints: false, textSpeed: 'instant', frameLimit: 'off', ...extra }), [quality, extra]);

export async function newGame(s) {
  const { page } = s;
  await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
  await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 30000 });
  await page.waitForTimeout(300);
  const talent = page.locator('.cr__tabs button', { hasText: 'Talent' }).first();
  if (await talent.count()) { await talent.click(); const o = page.locator('.hero-tpick__opt:not([disabled])').first(); if (await o.count()) await o.click(); }
  await page.locator('.cr__tabs button').first().click();
  await page.locator('.cr__name').first().fill('Alrik');
  await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
  await page.waitForFunction(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, { timeout: 60000 });
  await page.addStyleTag({ content: 'html.ohne-ui #ui-root{visibility:hidden!important}' });
  await page.waitForTimeout(500);
}

const time = (s, minute, storm) => s.g(([m, storm]) => { const G = window.__game; G.debug.setTime(m); /* seit einer Stunde – sonst blendet es erst ein; ohne Vorgabe würfelte jedes neue Spiel sein eigenes Wetter */ G.weather.forced = null; G.weather.force(storm ? 'storm' : 'clear', G.debug.state().world.day, m - 60, 300); }, [minute, storm]);

export async function place(s, { area = X, x, z, yaw, pitch = 0.2, minute, storm = false }, wait = 1800) {
  await time(s, minute, storm);
  await s.g((a) => window.__game.debug.teleport(...a), [area, x, z, yaw]);
  await s.g(([y, p]) => window.__game.debug.look(y, p), [yaw, pitch]);
  await s.page.waitForTimeout(wait);
}

export async function talk(s, id, minute) {
  await time(s, minute, false);
  const n = await s.g((id) => window.__game.debug.npc(id), id);
  if (!n) return false;
  // rundum mehrere Standorte probieren (Theke, Wände, andere Leute im Weg)
  for (const d of [1.3, 1.7, 1.0]) for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    await s.g((v) => window.__game.debug.teleport(...v), [n.area, n.x + Math.sin(a) * d, n.z + Math.cos(a) * d, 0]);
    await s.g((v) => window.__game.debug.faceTowards(...v), [n.x, n.z]);
    await s.page.waitForTimeout(250);
    const sel = await s.g(() => window.__game.debug.selection());
    if (sel?.id === `npc:${id}` && sel.inRange !== false && !sel.blocked) { await s.g(() => window.__game.debug.interact()); await s.page.waitForTimeout(2600); return true; }
  }
  return false;
}
export async function leave(s) { await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(700); }

/** Bild ohne Oberfläche speichern und Bildpunkte auswerten: Anteil fast schwarz, Anteil ausgebrannt, mittlere Helligkeit */
export async function shot(s, path) {
  await s.g(() => document.documentElement.classList.add('ohne-ui'));
  await s.page.waitForTimeout(120);
  const png = await s.page.screenshot({ path });
  await s.g(() => document.documentElement.classList.remove('ohne-ui'));
  return s.g(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), bmp = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, n = d.length / 4;
    let black = 0, burnt = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += l; if (l < 4) black++; if (Math.min(d[i], d[i + 1], d[i + 2]) > 250) burnt++; }
    return { schwarz: +((100 * black) / n).toFixed(2), ausgebrannt: +((100 * burnt) / n).toFixed(2), hell: +(sum / n).toFixed(1) };
  }, png.toString('base64'));
}
