// Nachprüfung 2.20: zweite Wege und Enden, echtes Lesen, Ratschläge, Preisnachlässe, Rauchkugeln, Kamera im langen Lauf – als Zwerg/Kämpfer.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer', race: 'Zwerg', name: 'Borin' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re, quiet) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 320) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); const n = await dlg(); if (!quiet) t.log('  →', re.source, '::', n ? n.text.slice(0, 70) : '(Ende)'); return true; };
const has = async (re) => { const d = await dlg(); return !!(d && d.options.some((x) => re.test(x.text))); };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending].join('/') : 'null'; }, id);
const inv = (id) => t.g((i) => { const s = window.__game.debug.state().inventory.stacks.find((x) => x.id === i); return s ? s.qty : 0; }, id);
const flag = (f) => t.g((x) => !!window.__game.debug.state().world.flags[x], f);
const gold = () => t.g(() => { const s = window.__game.debug.state(); return s.player?.gold ?? s.gold ?? s.inventory?.gold; });
const camlog = async (tag) => t.log('  KAMERA', tag, await t.g(() => { const g = window.__game; const c = g.cam; const pc = g.graphics.camera; return JSON.stringify({ fov: +pc.fov.toFixed(1), ziel: +c.targetDistance.toFixed(2), abstand: +c.distance.toFixed(2), bereich: g.world.active.id.split('.').pop() }); }));
const open = async (id) => { if (!(await t.talk(id))) return false; await t.frames(10); return true; };
const use = async (id, x, z, tx, tz, waitFlag, way) => {
  let sel = null;
  for (const [dx, dz] of [[0, 0], [0.5, 0.4], [-0.5, 0.4], [0.4, -0.6], [-0.6, -0.4]]) {
    await t.tp(A, x + dx, z + dz, Math.atan2(tx - x - dx, tz - z - dz)); await t.frames(6);
    sel = await t.g(() => window.__game.debug.selection());
    if (sel && sel.id && sel.id.includes(id) && sel.inRange) break;
  }
  if (!(sel && sel.id && sel.id.includes(id) && sel.inRange)) { t.log('  NICHT WÄHLBAR', id, JSON.stringify(sel).slice(0, 160)); return false; }
  await t.page.keyboard.press('e'); await t.page.waitForTimeout(1300);
  const btns = await t.g(() => [...document.querySelectorAll('.ui button')].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim().slice(0, 50)).filter((x) => /\[/.test(x)));
  if (btns.length) { t.log('  Wege', JSON.stringify(btns)); const b = t.page.locator('.ui button:visible', { hasText: way ?? '[' }).first(); if (await b.count()) { await b.click(); await t.page.waitForTimeout(600); } }
  if (waitFlag) { const ok = await t.page.waitForFunction((f) => !!window.__game.debug.state().world.flags[f], waitFlag, { timeout: 240000 }).then(() => true).catch(() => false); t.log('  ', id, waitFlag, ok ? 'gesetzt' : 'NICHT gesetzt'); }
  await t.page.waitForTimeout(700);
  return true;
};
const read = async (area, id, x, z, tx, tz, f) => {
  let ok = false;
  for (const [dx, dz] of [[0, 0], [0.4, 0.3], [-0.4, 0.3], [0.3, -0.4], [0, 0.6]]) {
    await t.tp(area, x + dx, z + dz, Math.atan2(tx - x - dx, tz - z - dz)); await t.frames(6);
    const sel = await t.g(() => window.__game.debug.selection());
    if (sel && sel.id && sel.id.includes(id) && sel.inRange) { ok = true; break; }
  }
  if (!ok) { t.log('  NICHT LESBAR', id, JSON.stringify(await t.g(() => window.__game.debug.selection())).slice(0, 140)); return; }
  await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500);
  t.log('  gelesen', id, 'Flag', f, await flag(f));
  await t.page.keyboard.press('Escape'); await t.frames(5);
  const cont = t.page.locator('.ui button:visible', { hasText: 'Fortsetzen' }).first(); if (await cont.count()) { await cont.click(); await t.frames(4); }
};
const tradeChips = async (npc, re) => {
  if (!(await open(npc))) return;
  const d = await dlg(); const o = d.options.find((x) => re.test(x.text));
  if (!o) { t.log('  Handel: Option fehlt', d.options.map((x) => x.text).join(' | ').slice(0, 200)); await t.endDialog(); return; }
  await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.page.waitForTimeout(2000);
  const txt = await t.g(() => { const e = [...document.querySelectorAll('.ui *')].find((x) => /Preise:/.test(x.textContent) && x.textContent.length < 200 && x.offsetParent !== null); return e ? e.textContent.trim() : '(keine Preiszeile)'; });
  t.log('  Handel', npc, '::', txt.slice(0, 150));
  await t.shot('trade_' + npc);
  await t.page.keyboard.press('Escape'); await t.frames(4); await t.endDialog();
};
t.log('Held', JSON.stringify(await t.g(() => { const s = window.__game.debug.state(); return [s.hero?.race ?? s.player?.appearance?.race, s.hero?.classId ?? s.hero?.class]; })));
await camlog('Start');
if (await open('allanon')) { t.log('ALLANON ::', (await dlg()).text.slice(0, 60)); await pick(/sieben am Fluss/); await t.endDialog(); }
await t.time(12 * 60); await t.frames(30);
// Thorwall: Fuge mit Steinkunde (ohne Milos Griff)
if (await open('thorwall')) { await pick(/Fuge an der Brücke/); await pick(/Abgemacht/); await t.endDialog(); }
await use('chk.bridge_joint', 34.6, 3.2, 35.6, 3.3, 'q_thorwall.opened', 'Steinkunde');
t.log('q_thorwall', await q('q_thorwall'), 'Milos Tipp', await flag('milo.joint_tip'), 'Keil', await inv('rune_wedge'));
if (await open('thorwall')) { await pick(/lag dieser Keil/); await t.endDialog(); }
t.log('q_thorwall', await q('q_thorwall'));
await tradeChips('thorgrim', /Waren|kaufen|schmied|Angebot|zeig/i);
await camlog('nach Schmied');
// Milo: Ende „ausgelegt“
if (await open('milo')) { await pick(/Geschäfte helfen/); await pick(/Ich frage beide/); await t.endDialog(); }
if (await open('hilde')) { await pick(/Tragriemens/); await t.endDialog(); }
if (await open('brakk')) { await pick(/Tragriemen/); await pick(/etwas anderes/, true); await pick(/Kiepe hast/, true); await t.page.waitForTimeout(1500); t.log('  Steinsalz gekauft', JSON.stringify(await t.g(() => window.__game.buy('merchant.pedlar', 'rock_salt', 1)))); await t.page.keyboard.press('Escape'); await t.frames(4); await t.endDialog(); }
const g0 = await gold();
if (await open('milo')) { await pick(/erst das Salz/); await pick(/lege das Salz aus/); await t.endDialog(); }
t.log('q_milo', await q('q_milo'), 'Gold', g0, '→', await gold(), 'Salz', await inv('rock_salt'));
await tradeChips('brakk', /Kiepe hast/);
// Lionora: Texte wirklich lesen
if (await open('lionora')) { await pick(/der es gesehen hat/); await t.endDialog(); }
await t.time(9 * 60); await t.frames(20);
const aldric = await t.g(() => window.__game.debug.npc('aldric'));
t.log('Aldric', aldric.area, aldric.x.toFixed(1), aldric.z.toFixed(1));
await read(aldric.area, 'read.chronicle', -3.0, -2.2, -3.6, -3.1, 'main.chronicle_read');
await read(A, 'read.ruin_tablet', 123.6, -129.4, 123, -130.5, 'ruin.tablet_read');
t.log('q_lionora', await q('q_lionora'));
await t.time(12 * 60); await t.frames(30);
if (await open('lionora')) { await pick(/Chronik und die Steintafel/); await t.endDialog(); }
t.log('q_lionora', await q('q_lionora'));
await camlog('nach Lionora');
// Ratschläge: fremde Aufträge im Spielstand aktiv setzen
await t.g(() => { const s = window.__game.debug.state(); const set = (id, stage) => { if (!s.quests[id] || s.quests[id].status !== 'active') s.quests[id] = { status: 'active', stage, journal: [] }; }; set('q_main', 'omen'); set('q_prisoner', 'search'); set('q_mead', 'ask_ida'); set('q_letter', 'deliver'); set('q_ruin', 'investigate'); set('q_undead', 'slay'); set('q_goblins', 'find_camp'); set('q_wolves', 'find_den'); set('q_circle', 'find'); set('q_moonwort', 'collect'); });
await t.frames(20);
const advice = { thorwall: [/über den Silberstollen/, /gefangen gehalten/], milo: [/wegen seines Mets/], pelaios: [/Brief zur Brückenwache/, /Junge aus dem Dorf/], tibba: [/über die Alte Warte zusammengetragen/, /Toten keine Ruhe/], yaevis: [/Goblinspuren gesehen/, /Wölfe ihren Bau/], lionora: [/Steine mit einer Inschrift/, /zweiter Stern/], allanon: [/Mondkraut/, /heulen nachts Wölfe/] };
let okCount = 0, total = 0;
for (const [id, list] of Object.entries(advice)) {
  if (!(await open(id))) { t.log('RAT', id, 'nicht ansprechbar'); total += list.length; continue; }
  for (const re of list) { total++; if (await pick(re, true)) { okCount++; const n = await dlg(); t.log('RAT', id, re.source, '::', n.text.slice(0, 60)); if (id === 'pelaios' && /Junge/.test(re.source)) { const b0 = await inv('smoke_ball'); await pick(/im Stollen brauchen/, true); t.log('  Rauchkugeln', b0, '→', await inv('smoke_ball')); await pick(/etwas anderes/, true); await pick(/Junge aus dem Dorf/, true); t.log('  erneut angeboten (soll nein):', await has(/im Stollen brauchen/)); } await pick(/etwas anderes/, true); } }
  await t.endDialog();
}
t.log('Ratschläge', okCount, 'von', total);
await camlog('Ende (nach vielen Gesprächen)');
await t.tp(A, 60, 40, 0.3); await t.frames(60); await t.shot('end_camp');
await t.done();
