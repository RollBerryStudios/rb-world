// 2.24: Menüfenster (Spielstände, Einstellungen mit allen Reitern, Steuerung) und die Einblendung zum ersten
// abgeschlossenen Auftrag – bei 1280×720 und 1024×600.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer', size: [1280, 720] });
let TAG = '1280x720';
const clipped = () => t.g(() => {
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  for (const e of document.querySelectorAll('body *')) {
    if (!(e instanceof HTMLElement) || e.offsetParent === null) continue;
    const own = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().length > 1);
    if (!own) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const label = `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}: „${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)}“`;
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible') out.push(`BREITE ${e.scrollWidth}>${e.clientWidth} ${label}`);
    if (e.scrollHeight > e.clientHeight + 2 && (cs.overflowY === 'hidden' || cs.overflowY === 'clip')) out.push(`HÖHE ${e.scrollHeight}>${e.clientHeight} ${label}`);
    if (r.right > vw + 1 || r.left < -1 || r.bottom > vh + 1 || r.top < -1) {
      let p = e.parentElement, scroll = false;
      while (p) { const pc = getComputedStyle(p); if (/(auto|scroll)/.test(pc.overflowY + pc.overflowX)) { scroll = true; break; } p = p.parentElement; }
      if (!scroll) out.push(`AUSSERHALB (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}) ${label}`);
    }
  }
  return [...new Set(out)];
});
const report = async (name) => { const c = await clipped(); t.log(`${TAG} ${name}: ${c.length ? c.length + ' Befunde' : 'in Ordnung'}`); for (const x of c.slice(0, 12)) t.log('   ', x); await t.shot(`${TAG}_${name}`); return c.length; };
const size = async (w, h) => { await t.page.setViewportSize({ width: w, height: h }); TAG = `${w}x${h}`; await t.page.waitForTimeout(800); await t.frames(4); };
await t.newGame();
// Einblendung „Auftrag abgeschlossen“ mit dem Hinweis auf Tagebuch und Karte: Berthold im Krug ansprechen
const dlg = () => t.g(() => window.__game.debug.dialog());
await t.time(10 * 60); await t.frames(10);
const b = await t.g(() => window.__game.debug.npc('berthold'));
let talked = false;
for (const [dx, dz] of [[0, 1.6], [0, -1.6], [1.6, 0], [-1.6, 0], [1.2, 1.2], [-1.2, 1.2], [1.2, -1.2], [-1.2, -1.2], [0, 2.2], [2.2, 0], [0, -2.2], [-2.2, 0]]) {
  await t.g(([a, x, z]) => window.__game.debug.teleport(a, x, z, 0), [b.area, b.x + dx, b.z + dz]);
  await t.frames(3);
  await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [b.x, b.z]);
  await t.frames(3);
  const hit = await t.g(() => { const g = window.__game; const s = g.debug.selection(); if (s && s.id === 'npc:berthold' && s.inRange && !s.blocked) { g.debug.interact(); return true; } return false; });
  if (hit) { await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 30000 }).catch(() => null); if (await dlg()) { talked = true; break; } }
}
t.log('Berthold angesprochen:', talked, talked ? (await dlg()).text.slice(0, 90) : '');
if (talked) {
  const d = await dlg();
  t.log('  Antworten:', d.options.map((o) => o.text).join(' | '));
  await report('gespraech_berthold');
  await t.endDialog();
  await t.page.waitForFunction(() => { const e = document.querySelector('.hud-toast.is-visible .hud-toast__text'); return e && /Tagebuch \(J\)/.test(e.textContent); }, undefined, { timeout: 120000 }).catch(() => t.log('Einblendung mit Tagebuch-Hinweis nicht erschienen'));
  for (const [w, h] of [[1280, 720], [1024, 600]]) {
    await size(w, h);
    const toast = await t.g(() => { const e = document.querySelector('.hud-toast__text'); const box = document.querySelector('.hud-toast'); return e ? { text: e.textContent, sh: e.scrollHeight, ch: e.clientHeight, visible: box.classList.contains('is-visible') } : null; });
    t.log(TAG, 'Einblendung:', JSON.stringify(toast));
    await t.shot(`${TAG}_einblendung_abgeschlossen`);
  }
  await size(1280, 720);
  await t.page.waitForTimeout(12000);
}
// Menüfenster
for (const [w, h] of [[1280, 720], [1024, 600]]) {
  await size(w, h);
  for (const label of ['Spielstände', 'Einstellungen', 'Steuerung']) {
    if ((await t.g(() => window.__game.debug.mode())) === 'playing') { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1500); }
    const item = t.page.locator('button.mm__item', { hasText: label }).first();
    if (!(await item.count())) { t.log(TAG, 'Menüpunkt fehlt:', label); continue; }
    try { await item.click({ timeout: 40000 }); } catch (e) { t.log('Klick fehlgeschlagen', label, String(e.message).slice(0, 60)); continue; }
    await t.page.waitForTimeout(1800);
    await report('menue_' + label.toLowerCase());
    const tabs = await t.page.locator('.ui-tab:visible').all();
    for (let i = 0; i < Math.min(tabs.length, 8); i++) {
      try { const name = (await tabs[i].textContent()).trim(); await tabs[i].click({ timeout: 20000 }); await t.page.waitForTimeout(900); await report(`menue_${label.toLowerCase()}_${name.toLowerCase().replace(/[^a-zäöü]+/g, '')}`); } catch { /* nicht klickbar */ }
    }
    await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1000);
  }
  for (let i = 0; i < 3; i++) { if ((await t.g(() => window.__game.debug.mode())) === 'playing') break; await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(800); }
}
t.log('Modus am Ende:', await t.g(() => window.__game.debug.mode()));
await t.done();
