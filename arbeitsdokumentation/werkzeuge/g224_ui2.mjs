// 2.24: Nachprüfung der Oberfläche nach den Korrekturen – Klassenkarten, langer Name im HUD, Einblendung in ganzen
// Sätzen, Einstellungen/Steuerung/Spielstände – bei 1280×720 und 1024×600.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer', size: [1280, 720], name: 'Maximiliane von Hohenstein' });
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
// 1) Heldenerstellung: Klassenkarten bei beiden Größen
await t.openCreator();
for (const [w, h] of [[1280, 720], [1024, 600]]) { await size(w, h); await t.tab('Klasse'); await t.frames(4); await report('klassenkarten'); }
await size(1280, 720);
await t.finishCreator();
t.log('Version', await t.g(() => window.__game.version));
// 2) HUD mit langem Namen; Einblendung beim ersten Auftrag (Berthold ansprechen = „Ankunft“ abgeschlossen)
for (const [w, h] of [[1280, 720], [1024, 600]]) {
  await size(w, h);
  const id = await t.g(() => { const e = document.querySelector('.hud-id__class'); return e ? [e.className, e.textContent, [...e.children].map((c) => `${c.scrollWidth}/${c.clientWidth}`).join(' ')].join(' | ') : null; });
  t.log(TAG, 'HUD-Name:', id);
  await report('hud_langer_name');
}
await size(1280, 720);
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['met.berthold'] = true; });
await t.page.waitForFunction(() => { const e = document.querySelector('.hud-toast.is-visible .hud-toast__text'); return e && e.textContent.length > 20; }, undefined, { timeout: 120000 }).catch(() => t.log('keine Einblendung erschienen'));
for (const [w, h] of [[1280, 720], [1024, 600]]) {
  await size(w, h);
  const toast = await t.g(() => { const e = document.querySelector('.hud-toast__text'); const b = document.querySelector('.hud-toast'); return e ? { text: e.textContent, sh: e.scrollHeight, ch: e.clientHeight, visible: b.classList.contains('is-visible'), bottom: Math.round(b.getBoundingClientRect().bottom) } : null; });
  t.log(TAG, 'Einblendung:', JSON.stringify(toast));
  await t.shot(`${TAG}_einblendung`);
}
await size(1280, 720);
await t.page.waitForTimeout(9000);
// 3) Menü: Spielstände, Einstellungen (alle Reiter), Steuerung – bei beiden Größen
for (const [w, h] of [[1280, 720], [1024, 600]]) {
  await size(w, h);
  for (const label of ['Spielstände', 'Einstellungen', 'Steuerung']) {
    if ((await t.g(() => window.__game.debug.mode())) === 'playing') { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1200); }
    const b = t.page.getByText(label, { exact: true }).first();
    if (!(await b.count())) { t.log(TAG, 'Menüpunkt fehlt:', label); continue; }
    await b.click({ timeout: 5000 }).catch((e) => t.log('Klick fehlgeschlagen', label, e.message.slice(0, 80)));
    await t.page.waitForTimeout(1500);
    await report('menue_' + label.toLowerCase());
    const tabs = await t.page.locator('.ui-tab:visible').all();
    for (let i = 0; i < Math.min(tabs.length, 8); i++) {
      try { const name = (await tabs[i].textContent()).trim(); await tabs[i].click({ timeout: 2000 }); await t.page.waitForTimeout(700); await report(`menue_${label.toLowerCase()}_${name.toLowerCase().replace(/[^a-zäöü]+/g, '')}`); } catch { /* nicht klickbar */ }
    }
    await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(900);
  }
  for (let i = 0; i < 3; i++) { if ((await t.g(() => window.__game.debug.mode())) === 'playing') break; await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(700); }
}
// 4) Gespräche (viele Antworten, langer Text) und Handel bei beiden Größen
const dlg = () => t.g(() => window.__game.debug.dialog());
for (const [w, h] of [[1280, 720], [1024, 600]]) {
  await size(w, h);
  for (const [id, hour] of [['ida', 10], ['elinor', 10], ['thorgrim', 10], ['aldric', 9]]) {
    await t.time(hour * 60); await t.frames(12);
    if (await t.talk(id)) { await t.frames(12); const d = await dlg(); t.log(TAG, id, 'Antworten', d.options.length, '| Textlänge', d.text.length); await report('gespraech_' + id); await t.endDialog(); }
  }
  await t.time(10 * 60); await t.frames(12);
  if (await t.talk('thorgrim')) {
    await t.frames(6);
    const d = await dlg();
    const o = d.options.find((x) => /Waren/i.test(x.text));
    if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.page.waitForTimeout(2500); await report('handel'); await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(800); }
    await t.endDialog();
  }
}
t.log('Modus am Ende:', await t.g(() => window.__game.debug.mode()));
await t.done();
