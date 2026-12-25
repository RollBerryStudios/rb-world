// Inventar und Handel mit Pfeiltasten: Auswahl wandert, Eingabe benutzt bzw. kauft.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
await t.g(() => { const s = window.__game.debug.state(); s.player.hp = Math.max(1, s.player.hp - 10); });
const detail = () => t.g(() => { const e = document.querySelector('.inv__detail h3, .inv__detail .inv__dname, .inv__detail [class*="name"]'); return e ? e.textContent.trim() : null; });
await t.page.keyboard.press('i'); await t.page.waitForTimeout(1500);
const d0 = await detail();
await t.page.keyboard.press('ArrowRight'); await t.page.waitForTimeout(400);
const d1 = await detail();
await t.page.keyboard.press('ArrowLeft'); await t.page.waitForTimeout(400);
const d2 = await detail();
const hp0 = await t.g(() => window.__game.debug.state().player.hp);
const first = await t.g(() => { const s = window.__game.debug.state(); return s.inventory.stacks.map((x) => x.id + ':' + x.qty).slice(0, 3); });
await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(800);
t.log('Inventar', JSON.stringify([d0, d1, d2]), 'Leben', hp0, '→', await t.g(() => window.__game.debug.state().player.hp), JSON.stringify(first), '→', JSON.stringify(await t.g(() => window.__game.debug.state().inventory.stacks.map((x) => x.id + ':' + x.qty).slice(0, 3))));
await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(600);
if (await t.talk('oswin')) {
  await t.frames(6);
  const d = await t.g(() => window.__game.debug.dialog());
  const o = d.options.find((x) => /Waren|kaufen|anzubieten|Angebot/i.test(x.text));
  if (o) {
    await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.page.waitForTimeout(2000);
    const act = () => t.g(() => { const e = document.querySelector('.trd__row.is-active'); return e ? e.textContent.trim().slice(0, 30) : null; });
    const a0 = await act(); await t.page.keyboard.press('ArrowDown'); await t.page.waitForTimeout(400);
    const a1 = await act(); await t.page.keyboard.press('ArrowRight'); await t.page.waitForTimeout(400);
    const a2 = await act(); await t.page.keyboard.press('ArrowLeft'); await t.page.waitForTimeout(400); await t.page.keyboard.press('ArrowDown'); await t.page.waitForTimeout(400);
    const a3 = await act();
    const g0 = await t.g(() => window.__game.debug.state().inventory.gold);
    await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(800);
    t.log('Handel', JSON.stringify([a0, a1, a2, a3]), 'Gold', g0, '→', await t.g(() => window.__game.debug.state().inventory.gold));
    for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(400); }
  }
  await t.endDialog();
}
await t.done();
