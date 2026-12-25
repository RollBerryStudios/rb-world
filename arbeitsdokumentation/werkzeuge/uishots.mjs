// Fenster der Oberfläche im Spiel: Inventar, Heldenbogen, Tagebuch, Karte, Pause, Handel.
import { start } from './lib.mjs';
const [URL, OUT, TAG = 'a'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.g(() => {
  const s = window.__game.debug.state();
  for (const [id, qty] of [['potion_heal_small', 2], ['bread', 3], ['fish_trout', 2], ['herb_moonwort', 4], ['old_coin', 3], ['gem_amber', 1], ['holy_water', 1], ['rope', 1], ['meal_pike', 1], ['candle', 2]]) s.inventory.stacks.push({ id, qty });
  s.inventory.gold = 135;
  s.player.hp = Math.max(5, s.player.hp - 9);
});
await t.time(14 * 60);
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(6);
await t.shot(`${TAG}_hud`);
for (const [key, name] of [['i', 'inventory'], ['c', 'hero'], ['j', 'journal'], ['m', 'map']]) {
  await t.page.keyboard.press(key);
  await t.page.waitForTimeout(1500);
  await t.shot(`${TAG}_${name}`);
  await t.page.keyboard.press('Escape');
  await t.page.waitForTimeout(600);
}
await t.page.keyboard.press('Escape');
await t.page.waitForTimeout(1200);
await t.shot(`${TAG}_pause`);
await t.page.keyboard.press('Escape');
await t.page.waitForTimeout(600);
// Handel bei Oswin
await t.time(10 * 60);
if (await t.talk('oswin')) {
  await t.frames(6);
  const d = await t.g(() => window.__game.debug.dialog());
  const o = d.options.find((x) => /Waren|kaufen|anzubieten|Angebot/i.test(x.text));
  t.log('Handelsoption', o ? o.text : d.options.map((x) => x.text).join(' | ').slice(0, 200));
  if (o) {
    await t.g((i) => window.__game.chooseDialogOption(i), o.index);
    await t.page.waitForTimeout(2000);
    await t.shot(`${TAG}_trade`);
  }
}
await t.done();
