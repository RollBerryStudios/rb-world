// 2.24: Handel bei 960×540 nach der letzten Korrektur – „Kaufen“/„Verkaufen“ bei jedem Angebot im Bild?
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer', size: [960, 540], name: 'Maximiliane von Hohenstein' });
await t.newGame();
await t.g(() => { const s = window.__game.debug.state(); for (const [id, qty] of [['old_coin', 5], ['gem_amber', 1], ['iron_ingot', 2]]) s.inventory.stacks.push({ id, qty }); s.inventory.gold = 350; });
for (const [w, h] of [[960, 540], [1024, 600]]) {
  await t.page.setViewportSize({ width: w, height: h }); await t.page.waitForTimeout(800); await t.frames(4);
  const hud = await t.g(() => { const n = document.querySelector('.hud-id__name'); const c = document.querySelector('.hud-id__cls'); const b = document.querySelector('.hud-vitals').getBoundingClientRect(); return { name: n.textContent, breite: `${n.scrollWidth}/${n.clientWidth}`, zeilen: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight || '12')), klasse: c ? c.textContent : null, feld: `${Math.round(b.width)}x${Math.round(b.height)}` }; });
  t.log(`${w}x${h} HUD-Name:`, JSON.stringify(hud));
  await t.shot(`${w}x${h}_hud_name`, { x: 0, y: 0, width: 420, height: 200 });
  await t.time(10 * 60); await t.frames(12);
  if (!(await t.talk('thorgrim'))) { t.log('Thorgrim nicht ansprechbar'); continue; }
  await t.frames(6);
  const d = await t.g(() => window.__game.debug.dialog());
  const o = d.options.find((x) => /Waren/i.test(x.text));
  await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.page.waitForTimeout(2500);
  const names = await t.g(() => [...document.querySelectorAll('.trd__col .trd__rname')].map((e) => e.textContent.trim()));
  let bad = 0;
  for (const name of names) {
    const ok = await t.g((name) => { const r = [...document.querySelectorAll('.trd__row')].find((x) => x.querySelector('.trd__rname')?.textContent.trim() === name); if (!r) return false; r.click(); return true; }, name);
    if (!ok) continue;
    await t.page.waitForTimeout(500);
    const m = await t.g(() => { const c = document.querySelector('.trd__center'); const a = document.querySelector('.trd__action') ?? document.querySelector('.trd__reason'); const cr = c.getBoundingClientRect(); const ar = a ? a.getBoundingClientRect() : null; return { over: c.scrollHeight - c.clientHeight, cut: ar ? Math.round(ar.bottom - cr.bottom) : null }; });
    if (m.over > 1 || (m.cut ?? 0) > 1) { bad++; t.log(`${w}x${h}`, name, JSON.stringify(m)); }
  }
  t.log(`${w}x${h}: ${names.length} Einträge durchgeklickt, Detailfeld zu knapp bei ${bad}`);
  const pick = names.includes('Langschwert') ? 'Langschwert' : names[0];
  await t.g((name) => { [...document.querySelectorAll('.trd__row')].find((x) => x.querySelector('.trd__rname')?.textContent.trim() === name)?.click(); }, pick);
  await t.page.waitForTimeout(600);
  await t.shot(`${w}x${h}_handel_langschwert`);
  await t.g(() => { [...document.querySelectorAll('.trd__row')].find((x) => x.querySelector('.trd__rname')?.textContent.trim() === 'Brotlaib')?.click(); });
  await t.page.waitForTimeout(600);
  const ref = await t.g(() => { const c = document.querySelector('.trd__center'); const r = document.querySelector('.trd__reason'); const a = document.querySelector('.trd__action'); const cr = c.getBoundingClientRect(); return { refused: c.classList.contains('is-refused'), over: c.scrollHeight - c.clientHeight, grund: r ? r.textContent.trim() : null, knopfImBild: a.getBoundingClientRect().bottom <= cr.bottom + 1, knopfGesperrt: a.disabled }; });
  t.log(`${w}x${h} Brotlaib (nimmt der Schmied nicht):`, JSON.stringify(ref));
  await t.shot(`${w}x${h}_handel_abgelehnt`);
  await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(1200);
  await t.endDialog();
}
await t.done();
