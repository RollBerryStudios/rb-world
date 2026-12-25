// 2.23: strenge Prüfung im Spiel – Name vor dem Gespräch, erste Begegnung mit allen sieben, Ortsbegrüßungen,
// Szene nur mit allen sieben, Sprecherwechsel (Namensschild + Kamera).
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const plate = () => t.g(() => { const n = document.querySelector('.dlg__name'); const s = document.querySelector('.dlg__sub'); const tx = document.querySelector('.dlg__text'); return [n && n.textContent, s && s.textContent, tx && tx.querySelectorAll('.dlg__stage').length].join(' | '); });
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 400) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(6); return true; };
const has = async (re) => { const d = await dlg(); return !!(d && d.options.some((x) => re.test(x.text))); };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending].join('/') : 'null'; }, id);
const prompt = () => t.g(() => { const p = document.querySelector('.prompt, .hud__prompt, [class*="prompt"]'); return p ? p.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : null; });
// 1) Spielstart: Allanon steht auf der Straße – Name schon vor dem Gespräch
const n0 = await t.g(() => window.__game.debug.npc('allanon'));
await t.tp(A, n0.x + 0.2, n0.z + 1.6, 0); await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n0.x, n0.z]); await t.frames(20);
t.log('Aufforderung vor dem ersten Gespräch:', JSON.stringify(await prompt()), '| Auswahl:', JSON.stringify(await t.g(() => { const s = window.__game.debug.selection(); return s && [s.id, s.label, s.sub]; })));
await t.shot('allanon_prompt');
if (await t.talk('allanon')) { await t.frames(60); t.log('Allanon Schild:', await plate()); t.log('  Text:', (await dlg()).text.slice(0, 200)); t.log('  Antworten:', (await dlg()).options.map((o) => o.text).join(' | ')); await t.shot('allanon_intro'); await t.endDialog(); }
// 2) erste Begegnung mit den anderen sechs (zu ihrer Tageszeit)
for (const [id, min] of [['milo', 10 * 60 + 50], ['tibba', 11 * 60 + 30], ['pelaios', 9 * 60 + 30], ['thorwall', 8 * 60], ['lionora', 12 * 60 + 30], ['yaevis', 10 * 60 + 30]]) {
  await t.time(min); await t.frames(30);
  if (await t.talk(id)) { await t.frames(60); const d = await dlg(); t.log(id, 'Schild:', await plate()); t.log('  Text:', d.text.slice(0, 160)); t.log('  Antworten:', d.options.length, d.options.map((o) => o.text).join(' | ').slice(0, 300)); await t.shot(`${id}_intro`); await t.endDialog(); }
}
// 3) Ortsbegrüßungen: Thorwall im Tempel / unterwegs, Allanon an der Linde
await t.time(8 * 60 + 10); await t.frames(20);
if (await t.talk('thorwall')) { await t.frames(20); t.log('Thorwall 8:10 (Tempel):', (await dlg()).text.slice(0, 110)); await t.endDialog(); }
await t.time(12 * 60); await t.frames(20);
if (await t.talk('allanon')) { await t.frames(20); t.log('Allanon 12:00 (Linde):', (await dlg()).text.slice(0, 110)); await t.endDialog(); }
// 4) Szene nur mit allen sieben
await t.g(() => { const s = window.__game.debug.state(); for (const id of ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon']) s.world.flags['met.' + id] = true; s.quests.q_company = { status: 'active', stage: 'fire', journal: [] }; });
await t.time(12 * 60 + 10); await t.frames(30);
if (await t.talk('thorwall')) { await t.frames(10); await pick(/Ich kenne jetzt alle sieben/); await t.frames(10); t.log('Mittags (Schmiede):', (await dlg()).nodeId, '|', (await dlg()).text.slice(0, 120), '| q_company', await q('q_company')); await t.endDialog(); }
await t.time(21 * 60 + 50); await t.frames(30);
const near = () => t.g(() => { const g = window.__game; const th = g.debug.npc('thorwall'); return ['milo', 'pelaios', 'tibba', 'allanon', 'yaevis', 'lionora'].map((id) => { const n = g.debug.npc(id); return `${id}:${n.node}${n.walking ? '~' : ''}:${Math.hypot(n.x - th.x, n.z - th.z).toFixed(0)}m:${n.activity}`; }).join(' '); });
t.log('21:50 Thorwall', JSON.stringify((await t.g(() => window.__game.debug.npc('thorwall'))).node), '|', await near());
if (await t.talk('thorwall')) { await t.frames(10); await pick(/Ich kenne jetzt alle sieben/); await t.frames(10); t.log('21:50 (Yaevis schon fort):', (await dlg()).nodeId, '| q_company', await q('q_company')); await t.endDialog(); }
await t.time(20 * 60); await t.frames(40);
t.log('20:00', await near());
await t.tp(A, 64, 51.5, Math.PI); await t.frames(40); await t.shot('feuer_2000');
if (await t.talk('thorwall')) { await t.frames(10); await pick(/Ich kenne jetzt alle sieben/); await t.frames(30); t.log('20:00 (alle da):', (await dlg()).nodeId, '| q_company', await q('q_company')); await t.shot('welcome'); await t.endDialog(); }
// 5) Rat: Sprecherwechsel
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_lionora = { status: 'completed', stage: 'answer', ending: 'default', journal: [] }; s.quests.q_council = { status: 'active', stage: 'council', journal: [] }; });
await t.time(20 * 60 + 5); await t.frames(30);
if (await t.talk('thorwall')) {
  await t.frames(10); await pick(/Frage, die ans Feuer/); await t.frames(40);
  for (let i = 1; i <= 8; i++) {
    const d = await dlg(); t.log(`Rat ${i}:`, d.nodeId, '| Schild:', await plate(), '|', d.text.slice(0, 70));
    await t.frames(30); await t.shot(`rat${i}`);
    if (i < 7) await pick(/Weiter zuhören/); else if (i === 7) await pick(/was ist nun abgemacht/);
    await t.frames(30);
  }
  await t.endDialog();
}
t.log('q_council', await q('q_council'));
await t.done();
