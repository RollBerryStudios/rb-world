// 2.23: Feuerrunde mit Sitzklötzen, Rat (Stimmungen, Kamera), Thorwall allein → Vertröstung
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const plate = () => t.g(() => { const n = document.querySelector('.dlg__name'); const m = document.querySelector('.dlg__mood'); return [n && n.textContent, m && m.textContent].join(' / '); });
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(6); return true; };
const cam = async (d) => { await t.g((x) => { const c = window.__game.cam; c.targetDistance = x; c.distance = x; }, d); };
const done = (stage) => ({ status: 'completed', stage, ending: 'default', journal: [] });
await t.g((d) => { const s = window.__game.debug.state(); for (const id of ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon']) s.world.flags['met.' + id] = true; s.world.flags['thorwall.welcomed'] = true; s.quests.q_company = d[0]; s.quests.q_lionora = d[1]; s.quests.q_council = { status: 'active', stage: 'council', journal: [] }; }, [done('fire'), done('answer')]);
await t.time(20 * 60 + 5); await t.frames(60);
t.log('Sitzen:', await t.g(() => ['thorwall', 'milo', 'pelaios', 'tibba', 'allanon', 'yaevis', 'lionora'].map((id) => { const n = window.__game.debug.npc(id); return `${id}:${n.node}:${n.activity}`; }).join(' ')));
await t.tp(A, 64, 52.5, Math.PI); await cam(5.5); await t.frames(60); await t.shot('feuer_sitzend');
await t.tp(A, 70.5, 45, -Math.PI / 2); await t.frames(60); await t.shot('feuer_seite');
if (await t.talk('thorwall')) {
  await t.frames(30); t.log('Thorwall am Feuer:', await plate(), '|', (await dlg()).text.slice(0, 80)); await t.shot('thorwall_feuer');
  await pick(/Frage, die ans Feuer/); await t.frames(40); await t.shot('rat1');
  for (let i = 2; i <= 7; i++) { await pick(/Weiter zuhören/); await t.frames(50); t.log(`Rat ${i}:`, await plate()); if ([2, 3, 4, 6].includes(i)) await t.shot(`rat${i}`); }
  await t.endDialog();
}
// Thorwall allein in der Schmiede: Vertröstung, Auftrag bleibt offen
await t.time(12 * 60 + 10); await t.frames(30);
if (await t.talk('thorwall')) { await t.frames(10); await pick(/Frage, die ans Feuer/); await t.frames(10); t.log('mittags:', (await dlg()).text.slice(0, 110)); await t.endDialog(); }
// Lionora: erstes Gespräch (neuer Wortlaut)
await t.g(() => { const s = window.__game.debug.state(); delete s.world.flags['met.lionora']; });
await t.time(12 * 60 + 30); await t.frames(30);
if (await t.talk('lionora')) { await t.frames(20); t.log('Lionora:', (await dlg()).text.slice(0, 120)); await t.endDialog(); }
await t.done();
