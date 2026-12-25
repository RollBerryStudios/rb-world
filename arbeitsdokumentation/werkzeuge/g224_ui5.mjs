// 2.24: Nachkontrolle – Heldenerstellung in niedrigen Fenstern (Kopf/Fuß knapper), Tooltip der Volkskarten, sichtbare Einblendung.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer', size: [960, 540] });
let TAG = '960x540';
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
      // außerhalb des Fensters – nur melden, wenn kein rollbarer Vorfahr es erreichbar macht
      let p = e.parentElement, scroll = false;
      while (p) { const pc = getComputedStyle(p); if (/(auto|scroll)/.test(pc.overflowY + pc.overflowX)) { scroll = true; break; } p = p.parentElement; }
      if (!scroll) out.push(`AUSSERHALB (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}) ${label}`);
    }
  }
  return [...new Set(out)];
});
const report = async (name) => { const c = await clipped(); t.log(`${TAG} ${name}: ${c.length ? c.length + ' Befunde' : 'in Ordnung'}`); for (const x of c.slice(0, 14)) t.log('   ', x); await t.shot(`${TAG}_${name}`); };

const size = async (w, h) => { await t.page.setViewportSize({ width: w, height: h }); TAG = `${w}x${h}`; await t.page.waitForTimeout(800); await t.frames(4); };
await t.openCreator();
for (const [w, h] of [[960, 540], [1024, 600], [1280, 720]]) {
  await size(w, h);
  await t.page.mouse.move(w - 40, 40);
  await t.page.waitForTimeout(400);
  const box = await t.g(() => { const c = document.querySelector('.cr__content').getBoundingClientRect(); const ti = document.querySelector('.cr__title').getBoundingClientRect(); return { inhalt: Math.round(c.height), titel: Math.round(ti.height) }; });
  t.log(TAG, 'Höhe der Auswahl:', box.inhalt, 'px · Titelhöhe', box.titel, 'px');
  await report('creator_start');
  // Tooltip der Volkskarten: bleibt im Fenster
  const cards = await t.page.locator('.cr__race').all();
  let worst = 0, shown = 0;
  for (const c of cards) {
    await c.scrollIntoViewIfNeeded();
    await c.hover({ timeout: 20000 }).catch(() => null);
    await t.page.waitForTimeout(350);
    const r = await t.g(() => { const e = document.querySelector('.ui-tooltip.is-visible'); if (!e) return null; const b = e.getBoundingClientRect(); return { r: b.right - innerWidth, b: b.bottom - innerHeight, l: -b.left, t: -b.top }; });
    if (r) { shown++; worst = Math.max(worst, r.r, r.b, r.l, r.t); }
  }
  t.log(TAG, 'Volkskarten mit Tooltip:', shown, 'von', cards.length, '· größter Überstand über den Fensterrand:', Math.round(worst), 'px (negativ = innerhalb)');
  await t.shot(`${TAG}_creator_tooltip`);
  for (const tabName of ['Klasse', 'Dein Held']) { if (await t.tab(tabName)) { await t.page.mouse.move(w - 40, 40); await t.frames(4); await report('creator_' + tabName.toLowerCase().replace(' ', '')); } }
  await t.tab('Volk');
}
await size(1280, 720);
await t.finishCreator();
// Einblendung sichtbar festhalten: Text der ersten abgeschlossenen Aufgabe, bei beiden Größen
const text = await t.g(() => { const q = window.__game.debug.state(); return Object.keys(q.quests).join(','); });
t.log('Aufträge zu Beginn:', text);
t.log('Modus am Ende:', await t.g(() => window.__game.debug.mode()));
await t.done();
