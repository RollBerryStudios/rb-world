// 2.24: Nachkontrolle – Volkskarten bei 1024×600 und 1280×720, Handelszeile mit langem Grund bei beiden Größen.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer', size: [1024, 600] });
let TAG = '1024x600';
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
await report('creator_start');
const cards = await t.g(() => [...document.querySelectorAll('.cr__race')].map((c) => { const n = c.querySelector('.cr__race-name'); const tr = c.querySelector('.cr__race-trait'); return `${n.textContent} [${n.scrollWidth}/${n.clientWidth}] – ${tr.textContent} [${Math.round(tr.getBoundingClientRect().height)} px hoch]`; }));
for (const c of cards) t.log('   ', c);
await size(1280, 720);
await report('creator_start');
await size(960, 540);
await report('creator_start');
for (const tabName of ['Klasse', 'Hintergrund', 'Talent', 'Aussehen', 'Volk']) { if (await t.tab(tabName)) { await t.frames(4); await report('creator_' + tabName.toLowerCase()); } }
await size(1024, 600);
await t.finishCreator();
await t.g(() => { const s = window.__game.debug.state(); for (const [id, qty] of [['old_coin', 5], ['gem_amber', 1], ['fish_trout', 2], ['herb_moonwort', 4], ['rope', 1], ['iron_ingot', 2]]) s.inventory.stacks.push({ id, qty }); s.inventory.gold = 350; });
const dlg = () => t.g(() => window.__game.debug.dialog());
for (const [w, h] of [[1280, 720], [1024, 600], [960, 540]]) {
  await size(w, h);
  await t.time(10 * 60); await t.frames(12);
  if (await t.talk('thorgrim')) {
    await t.frames(6);
    const d = await dlg();
    const o = d.options.find((x) => /Waren/i.test(x.text));
    if (o) {
      await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.page.waitForTimeout(2500); await report('handel');
      const rows = await t.g(() => [...document.querySelectorAll('.trd__rsub')].map((e) => `${e.textContent.trim().slice(0, 90)} [${e.scrollWidth}/${e.clientWidth}, ${Math.round(e.getBoundingClientRect().height)} px]`).filter((x) => /kauft|Rucksack/.test(x)).slice(0, 6));
      for (const r of rows) t.log('   ', r);
      await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(800);
    } else t.log(TAG, 'keine Waren-Antwort:', d.options.map((x) => x.text).join(' | '));
    await t.endDialog();
  } else t.log(TAG, 'Thorgrim nicht ansprechbar');
  await report('hud');
}
t.log('Modus am Ende:', await t.g(() => window.__game.debug.mode()));
await t.done();
