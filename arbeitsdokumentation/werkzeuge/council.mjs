// Rat am Feuer (2.21): Beginn bei Lionora, mittags Vertröstung, abends die Szene mit allen sieben; dazu Fyra ein/aus.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); const n = await dlg(); t.log('  →', re.source, '::', n ? n.text.slice(0, 64) : '(Ende)'); return true; };
const has = async (re) => { const d = await dlg(); return !!(d && d.options.some((x) => re.test(x.text))); };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending].join('/') : 'null'; }, id);
const inv = (id) => t.g((i) => { const s = window.__game.debug.state().inventory.stacks.find((x) => x.id === i); return s ? s.qty : 0; }, id);
const fox = () => t.g(() => { const a = window.__game.world.animals; const f = a.list.find((x) => x.kind === 'fox'); return f ? [f.root.visible, a.obstacles().length] : null; });
await t.time(12 * 60); await t.frames(20);
// Fyra: sichtbar, nach Auftragsbeginn fort, nach der Befreiung wieder da
await t.tp(A, 60, 40, 0.3); await t.frames(30);
t.log('Fyra vorher (sichtbar, Hindernisse)', JSON.stringify(await fox()));
if (await t.talk('yaevis')) { await t.frames(8); await pick(/suchtest du etwas/); await pick(/Ich nehme das Ufer/); await t.endDialog(); }
await t.tp(A, 60, 40, 0.3); await t.frames(30);
t.log('Fyra während der Suche', JSON.stringify(await fox()));
await t.g(() => { const g = window.__game; const s = g.debug.state(); s.world.flags['q_yaevis.freed'] = true; g.world.syncState(s); });
await t.frames(30);
t.log('Fyra nach der Befreiung', JSON.stringify(await fox()));
// Rat: ohne Platz am Feuer bleibt der Auftrag auf „Platz“
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_lionora = { status: 'completed', stage: 'answer', ending: 'default', journal: [] }; });
if (await t.talk('lionora')) { await t.frames(8); await pick(/zweite Stern sein/); await pick(/trage die Frage ans Feuer/); await t.endDialog(); }
t.log('q_council ohne Platz', await q('q_council'));
if (await t.talk('thorwall')) { await t.frames(8); t.log('  Rat-Option ohne Platz (soll nein):', await has(/Frage, die ans Feuer/)); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['thorwall.welcomed'] = true; s.quests.q_company = { status: 'completed', stage: 'fire', ending: 'default', journal: [] }; s.quests.q_yaevis = { status: 'completed', stage: 'return', ending: 'default', journal: [] }; });
await t.frames(20);
if (await t.talk('thorwall')) { await t.frames(8); t.log('q_council mit Platz', await q('q_council')); await pick(/Frage, die ans Feuer/); await t.endDialog(); }
await t.time(19 * 60 + 40); await t.frames(40);
const i0 = {}; for (const id of ['smoke_ball', 'spark_powder', 'linden_tea', 'potion_heal_small', 'torch', 'rope']) i0[id] = await inv(id);
if (await t.talk('thorwall')) {
  await t.frames(8); await pick(/Frage, die ans Feuer/); await t.frames(20); await t.shot('council1');
  for (let i = 0; i < 6; i++) { await pick(/Weiter zuhören/); if (i === 4) { await t.frames(20); await t.shot('council6'); } }
  await t.frames(20); await t.shot('council7');
  await pick(/was ist nun abgemacht/); await t.frames(20); await t.shot('council8'); await t.endDialog();
}
t.log('q_council', await q('q_council'));
const i1 = {}; for (const id of Object.keys(i0)) i1[id] = (await inv(id)) - i0[id];
t.log('Gaben', JSON.stringify(i1));
await t.tp(A, 64, 50.5, Math.PI); await t.frames(50); await t.shot('fire_after');
await t.done();
