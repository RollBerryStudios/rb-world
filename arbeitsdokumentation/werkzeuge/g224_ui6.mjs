// 2.24: Menüfenster (Spielstände, Einstellungen mit allen Reitern, Steuerung) bei drei Größen – Klicks über die
// Seite selbst (elementFromPoint prüft, dass der Knopf wirklich oben liegt), dazu Handel und Einblendung.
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
const mode = () => t.g(() => window.__game.debug.mode());
const pauseOpen = () => t.g(() => !!document.querySelector('.ui-win--pause button.mm__item'));
const anyWin = () => t.g(() => document.querySelectorAll('.ui-win').length);
const wins = () => t.g(() => [...document.querySelectorAll('.ui-win')].map((e) => e.className.replace('ui-win ', '') + (getComputedStyle(e).opacity !== '1' ? `(op ${getComputedStyle(e).opacity})` : '')).join(' | '));
// Klick wie von Hand: Der Knopf muss an seiner Mitte das oberste Element sein
const clickItem = (sel, label) => t.g(([sel, label]) => {
  const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.trim() === label && x.offsetParent !== null);
  if (!b) return 'fehlt';
  const r = b.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (!top || !(top === b || b.contains(top))) return 'verdeckt von ' + (top ? top.tagName.toLowerCase() + '.' + String(top.className).slice(0, 60) : 'nichts');
  b.click();
  return 'ok';
}, [sel, label]);
await t.newGame();
await t.g(() => { const s = window.__game.debug.state(); for (const [id, qty] of [['old_coin', 5], ['gem_amber', 1], ['fish_trout', 2], ['herb_moonwort', 4], ['rope', 1], ['iron_ingot', 2]]) s.inventory.stacks.push({ id, qty }); s.inventory.gold = 350; });
for (const [w, h] of [[1280, 720], [1024, 600], [960, 540]]) {
  await size(w, h);
  for (const label of ['Spielstände', 'Einstellungen', 'Steuerung']) {
    if (!(await pauseOpen())) {
      for (let i = 0; i < 3 && (await anyWin()) > 0; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1500); }
      await t.page.keyboard.press('Escape');
      await t.page.waitForFunction(() => !!document.querySelector('.ui-win--pause button.mm__item'), undefined, { timeout: 60000 }).catch(() => t.log(TAG, 'Pause öffnet nicht'));
      await t.page.waitForTimeout(1200);
    }
    let res = await clickItem('button.mm__item', label);
    if (res !== 'ok') { t.log(TAG, label, '→', res, '| Fenster:', await wins()); await t.page.waitForTimeout(3000); res = await clickItem('button.mm__item', label); t.log(TAG, label, 'zweiter Versuch →', res); if (res !== 'ok') continue; }
    await t.page.waitForTimeout(2000);
    await report('menue_' + label.toLowerCase());
    const names = await t.g(() => [...document.querySelectorAll('.ui-win:last-of-type .ui-tab')].filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()));
    for (const name of names.slice(0, 8)) {
      const r = await clickItem('.ui-tab', name);
      if (r !== 'ok') { t.log(TAG, 'Reiter', name, '→', r); continue; }
      await t.page.waitForTimeout(1000);
      await report(`menue_${label.toLowerCase()}_${name.toLowerCase().replace(/[^a-zäöü]+/g, '')}`);
    }
    await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(2500);
    t.log(TAG, 'nach Schließen:', await mode(), '| Fenster:', await wins());
  }
  for (let i = 0; i < 4 && (await anyWin()) > 0; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1800); }
  // Handel
  await t.time(10 * 60); await t.frames(12);
  if (await t.talk('thorgrim')) {
    await t.frames(6);
    const d = await t.g(() => window.__game.debug.dialog());
    const o = d.options.find((x) => /Waren/i.test(x.text));
    if (o) {
      await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.page.waitForTimeout(2500);
      const names = await t.g(() => [...document.querySelectorAll('.trd__col .trd__rname')].map((e) => e.textContent.trim()));
      for (const pick of [names[0], 'Langschwert', 'Wappenschild', names[names.length - 1]]) {
        const ok = await t.g((name) => { const r = [...document.querySelectorAll('.trd__row')].find((x) => x.querySelector('.trd__rname')?.textContent.trim() === name); if (!r) return false; r.click(); return true; }, pick);
        if (!ok) continue;
        await t.page.waitForTimeout(900);
        const m = await t.g(() => { const c = document.querySelector('.trd__center'); const a = document.querySelector('.trd__action'); const cr = c.getBoundingClientRect(); const ar = a ? a.getBoundingClientRect() : null; const lists = [...document.querySelectorAll('.trd__list')].map((l) => Math.round(l.getBoundingClientRect().height)); return { detail: `${c.scrollHeight}/${c.clientHeight}`, knopf: ar ? (ar.bottom <= cr.bottom + 1 && ar.bottom <= innerHeight ? 'sichtbar' : `unter dem Rand (${Math.round(ar.bottom)} > ${Math.round(cr.bottom)})`) : 'kein Knopf', listen: lists.join('/') }; });
        t.log(TAG, 'Handel', pick, JSON.stringify(m));
      }
      await report('handel');
      await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(800);
    }
    await t.endDialog();
  } else t.log(TAG, 'Thorgrim nicht ansprechbar');
}
t.log('Modus am Ende:', await mode());
await t.done();
