// Rat und Wachen: Sprecherwechsel mit näherer Kamera
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const dlg = () => t.g(() => window.__game.debug.dialog());
const plate = () => t.g(() => { const n = document.querySelector('.dlg__name'); return n && n.textContent; });
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(6); return true; };
const done = (stage) => ({ status: 'completed', stage, ending: 'default', journal: [] });
await t.g((d) => { const s = window.__game.debug.state(); for (const id of ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon']) s.world.flags['met.' + id] = true; s.world.flags['thorwall.welcomed'] = true; s.quests.q_company = d[0]; s.quests.q_lionora = d[1]; s.quests.q_council = { status: 'active', stage: 'council', journal: [] }; }, [done('fire'), done('answer')]);
await t.time(20 * 60 + 5); await t.frames(40);
if (await t.talk('thorwall')) {
  await t.frames(10); await pick(/Frage, die ans Feuer/); await t.frames(40);
  for (let i = 1; i <= 7; i++) {
    await t.frames(40); t.log(`Rat ${i}:`, await plate()); await t.shot(`rat${i}`);
    if (i < 7) await pick(/Weiter zuhören/);
  }
  await pick(/was ist nun abgemacht/); await t.frames(40); t.log('Rat 8:', await plate()); await t.shot('rat8');
  await t.endDialog();
}
// Wachen
await t.g((d) => { const s = window.__game.debug.state(); s.quests.q_year = d; s.quests.q_shaft = d; s.quests.q_tracks = d; s.quests.q_main = { status: 'active', stage: 'prepare', journal: [] }; }, done('x'));
await t.frames(20);
if (await t.talk('thorwall')) {
  await t.frames(10); await pick(/Wir wissen jetzt/); await t.frames(30);
  for (let i = 1; i <= 8; i++) {
    await t.frames(40); t.log(`Wache ${i}:`, await plate(), '|', (await dlg()).text.slice(0, 60)); if ([2, 3, 5, 7].includes(i)) await t.shot(`wache${i}`);
    if (i < 8) await pick(/Weiter zuhören/);
  }
  await pick(/Dann halten wir Wache/); await t.frames(20); t.log('danach:', await plate(), (await dlg()).nodeId);
  await t.endDialog();
}
t.log('vigil_ready', await t.g(() => !!window.__game.debug.state().world.flags['thorwall.vigil_ready']));
await t.done();
