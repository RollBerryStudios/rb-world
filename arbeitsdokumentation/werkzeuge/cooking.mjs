import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.newGame();
await t.g(() => { const s = window.__game.debug.state(); s.inventory.stacks.push({ id: 'fish_trout', qty: 1 }, { id: 'fish_pike', qty: 1 }); s.inventory.gold = 20; });
await t.time(11 * 60);
if (await t.talk('rosa')) {
  await t.frames(6);
  let d = await t.g(() => window.__game.debug.dialog());
  // erstes Gespräch: Begrüßung, danach Themenliste
  const offer = d.options.find((x) => x.text.includes('aus meinem Fang'));
  t.log('Angebot', !!offer, d.options.map((x) => x.text).join(' | ').slice(0, 300));
  if (offer) {
    await t.g((i) => window.__game.chooseDialogOption(i), offer.index);
    await t.frames(8);
    await t.shot('cook_menu');
    d = await t.g(() => window.__game.debug.dialog());
    t.log('Rezepte', d.options.map((x) => `${x.enabled ? '+' : '-'}${x.text}`).join(' | '));
    const row = d.options.find((x) => x.text.includes('Hechtklößchen'));
    await t.g((i) => window.__game.chooseDialogOption(i), row.index);
    await t.frames(6);
    t.log('Rucksack', await t.g(() => { const s = window.__game.debug.state(); return JSON.stringify([s.inventory.stacks.filter((x) => /fish|meal/.test(x.id)), s.inventory.gold]); }));
  }
}
await t.done();
