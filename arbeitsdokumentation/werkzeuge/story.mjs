import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.newGame();
// Vorgeschichte herstellen: Alte Warte erledigt (Amulett im Tempel), Zwergenmauer offen, Hauptgeschichte auf „rest“
await t.g(() => {
  const s = window.__game.debug.state();
  const q = (status, stage, ending) => ({ status, stage, journal: [], ...(ending ? { ending } : {}), rewardGranted: status === 'completed', startedDay: 1 });
  s.quests.q_ruin = q('completed', 'report', 'temple');
  s.quests.q_main = q('active', 'rest');
  Object.assign(s.world.flags, { 'amulet.temple': true, 'met.aldric': true, 'mine.boulder_moved': true, 'mine.vault_found': true, 'main.chronicle_read': true, 'loc.mine_vault': true, 'main.ready': true, 'main.candle_given': true });
  s.world.checks['chk.mine_boulder'] = { result: 'success', day: 1 };
  s.world.checks['chk.mine_loose_stones'] = { result: 'success', day: 1 };
  s.inventory.stacks.push({ id: 'dawn_candle', qty: 1 });
  s.inventory.gold = 150;
});
await t.time(11 * 60);
await t.tp('eichenfurt.mine', 25.2, 16.6, Math.atan2(21.85 - 25.2, 13.75 - 16.6));
await t.frames(10);
await t.shot('heart_before');
// nah heran und benutzen
let used = false;
for (const [x, z] of [[23.2, 14.6], [22.9, 15.0], [23.4, 14.2], [22.4, 15.2]]) {
  await t.tp('eichenfurt.mine', x, z, Math.atan2(21.85 - x, 13.75 - z));
  await t.frames(4);
  const sel = await t.g(() => window.__game.debug.selection());
  t.log('sel', JSON.stringify(sel));
  if (sel && sel.id && sel.id.includes('star_heart') && sel.inRange) { await t.page.keyboard.press('e'); used = true; break; }
}
t.log('used', used);
if (used) {
  await t.page.waitForFunction(() => window.__game.debug.state().quests.q_main.stage === 'report', undefined, { timeout: 120000 }).catch(() => t.log('stage nicht gewechselt'));
  await t.frames(6);
  t.log('stage', await t.g(() => { const s = window.__game.debug.state(); return [s.quests.q_main.stage, s.world.flags['main.end.dawn'], s.world.flags['main.heart_resting']]; }));
  await t.shot('heart_after');
}
// Bericht bei Aldric → Chronik
await t.time(10 * 60);
if (await t.talk('aldric')) {
  await t.frames(6);
  const d = await t.g(() => window.__game.debug.dialog());
  const o = d.options.find((x) => x.text.includes('Kerze des ersten Morgens'));
  t.log('report option', !!o);
  if (o) {
    await t.g((i) => window.__game.chooseDialogOption(i), o.index);
    await t.frames(6);
    await t.shot('report_dialog');
    const d2 = await t.g(() => window.__game.debug.dialog());
    await t.g((i) => window.__game.chooseDialogOption(i), d2.options[0].index);
    await t.page.waitForTimeout(6000);
    await t.frames(4);
    await t.shot('chronicle');
    t.log('quest', await t.g(() => { const s = window.__game.debug.state(); return [s.quests.q_main.status, s.quests.q_main.ending, s.inventory.gold]; }));
  }
}
await t.done();
