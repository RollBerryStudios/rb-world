// Sieben Questlinien der Gefährten von Anfang bis Ende (Version 2.20).
import { start } from './lib.mjs';
const [URL, OUT, ONLY = ''] = process.argv.slice(2);
const want = (k) => !ONLY || ONLY.split(',').includes(k);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); const n = await dlg(); t.log('  →', re.source, '::', n ? n.text.slice(0, 80) : '(Ende)'); return true; };
const has = async (re) => { const d = await dlg(); return !!(d && d.options.some((x) => re.test(x.text))); };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending].join('/') : 'null'; }, id);
const inv = (id) => t.g((i) => { const s = window.__game.debug.state().inventory.stacks.find((x) => x.id === i); return s ? s.qty : 0; }, id);
const flag = (f) => t.g((x) => !!window.__game.debug.state().world.flags[x], f);
const gold = () => t.g(() => { const s = window.__game.debug.state(); return s.player?.gold ?? s.gold ?? s.inventory?.gold; });
const camlog = async (tag) => { const c = await t.g(() => { const c = window.__game.cam; return { t: +c.targetDistance.toFixed(2), d: +c.distance.toFixed(2), m: +c.maxDistance.toFixed(2), ceil: c.ceiling, b: !!c.bounds, area: window.__game.world.active.id.split('.').pop() }; }); t.log('   KAMERA', tag, JSON.stringify(c)); };
const open = async (id) => { await camlog('vor Gespräch ' + id); if (!(await t.talk(id))) return false; await t.frames(10); const d = await dlg(); t.log(id.toUpperCase(), '::', d.text.slice(0, 70)); return true; };
// Weltaktion: hinstellen, ansehen, E drücken, ggf. Weg wählen, auf Flag warten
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
  if (waitFlag) { const ok = await t.page.waitForFunction((f) => !!window.__game.debug.state().world.flags[f], waitFlag, { timeout: 90000 }).then(() => true).catch(() => false); t.log('  ', id, waitFlag, ok ? 'gesetzt' : 'NICHT gesetzt'); if (!ok) { const txt = await t.g(() => [...document.querySelectorAll('.ui *')].filter((e) => e.children.length === 0 && e.offsetParent !== null && e.textContent.length > 60).map((e) => e.textContent.slice(0, 140))[0] ?? ''); t.log('   Text:', txt); } }
  await t.page.waitForTimeout(700);
  // offene Ebene (Wegauswahl, Hinweis) schließen; ein versehentlich geöffnetes Pausenmenü über „Fortsetzen“ verlassen
  const layer = await t.g(() => { const l = document.querySelector('.ui-layers'); return !!l && [...l.children].some((c) => c.offsetParent !== null); });
  if (layer) { t.log('  Ebene offen →', (await t.g(() => { const l = document.querySelector('.ui-layers'); return l.textContent.trim().slice(0, 150); }))); await t.page.keyboard.press('Escape'); await t.frames(4); }
  const cont = t.page.locator('.ui button:visible', { hasText: 'Fortsetzen' }).first();
  if (await cont.count()) { await cont.click(); await t.frames(4); }
  await camlog('nach ' + id);
  return true;
};
await t.frames(40); await t.shot('start');
t.log('Start: Allanon', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('allanon'); return [n.x.toFixed(1), n.z.toFixed(1), n.activity]; })));
if (want('allanon')) {
  if (await open('allanon')) { await t.frames(20); await t.shot('allanon_first'); await pick(/sieben am Fluss/); await pick(/etwas anderes/); await pick(/bei etwas helfen/); await pick(/vom Wegrand/); await t.endDialog(); }
  t.log('q_company', await q('q_company'), 'q_allanon', await q('q_allanon'));
  await use('chk.wolf_watch', -128.6, -4.4, -129.4, -5.6, 'q_allanon.watched');
  t.log('q_allanon', await q('q_allanon'));
  if (await open('allanon')) { await pick(/Wolfspfad/); await t.endDialog(); }
  t.log('q_allanon', await q('q_allanon'), 'Sud', await inv('linden_tea'));
}
await t.time(12 * 60); await t.frames(30);
if (want('thorwall')) {
  if (await open('thorwall')) { await pick(/Fuge an der Brücke/); await pick(/Abgemacht/); await t.endDialog(); }
  t.log('q_thorwall', await q('q_thorwall'));
  await use('chk.bridge_joint', 34.6, 3.2, 35.6, 3.3, null);
  t.log('  ohne Tipp geöffnet (soll nein):', await flag('q_thorwall.opened'));
  if (await open('milo')) { await pick(/Fuge an der Brücke öffnet/); await t.endDialog(); }
  await use('chk.bridge_joint', 34.6, 3.2, 35.6, 3.3, 'q_thorwall.opened', 'Milos Griff');
  t.log('q_thorwall', await q('q_thorwall'), 'Keil', await inv('rune_wedge'));
  if (await open('thorwall')) { await pick(/lag dieser Keil/); await t.frames(15); await t.shot('thorwall_wedge'); await t.endDialog(); }
  t.log('q_thorwall', await q('q_thorwall'), 'Fürsprache', await flag('thorwall.vouched'), 'Keil', await inv('rune_wedge'));
}
if (want('milo')) {
  if (await open('milo')) { await pick(/Geschäfte helfen/); await pick(/Ich frage beide/); await t.endDialog(); }
  if (await open('hilde')) { await pick(/Tragriemens/); await t.endDialog(); }
  if (await open('brakk')) { await pick(/Tragriemen/); await t.endDialog(); }
  t.log('q_milo', await q('q_milo'));
  if (await open('milo')) { await pick(/erst das Salz/); t.log('  Salz auslegen ohne Salz (soll nein):', await has(/lege das Salz aus/)); await pick(/auf den Zaun/); await t.endDialog(); }
  t.log('q_milo', await q('q_milo'), 'Brezeln', await inv('salt_pretzel'));
}
if (want('pelaios')) {
  if (await open('pelaios')) { await pick(/Hilfe mit den Leinen/); await pick(/Zwölf Gold/); await t.endDialog(); }
  const at = (a, r) => [64 + Math.sin(a) * r, 45 + Math.cos(a) * r];
  let i = 1;
  for (const a of [0.24, 1.74, 4.51]) { const [x, z] = at(a, 9.9); const [sx, sz] = at(a, 11.0); await use(`chk.camp_peg${i}`, sx, sz, x, z, `q_pelaios.peg${i}`); i++; }
  await t.shot('pegs');
  if (await open('brakk')) { await pick(/Kiepe hast/); await t.page.waitForTimeout(1500); t.log('  Seil gekauft', JSON.stringify(await t.g(() => window.__game.buy('merchant.pedlar', 'rope', 1)))); await t.page.keyboard.press('Escape'); await t.frames(4); await t.endDialog(); }
  t.log('q_pelaios', await q('q_pelaios'), 'Seil', await inv('rope'));
  const g0 = await gold();
  if (await open('pelaios')) { await pick(/Heringe sitzen/); await t.endDialog(); }
  t.log('q_pelaios', await q('q_pelaios'), 'Gold', g0, '→', await gold(), 'Rauchkugel', await inv('smoke_ball'));
}
if (want('tibba')) {
  if (await open('tibba')) { await pick(/Ich gehe selbst/); await t.endDialog(); }
  await t.tp(A, 128, -128.5, Math.PI); await t.frames(60);
  t.log('q_tibba nach Besuch', await q('q_tibba'));
  if (await open('tibba')) { await pick(/stand am Aufgang/); await t.endDialog(); }
  t.log('q_tibba', await q('q_tibba'), 'Kreide', await inv('chalk_sigil'));
  await use('chk.tibba_mark', 128, -128.9, 128, -130, 'q_tibba.marked', 'Tibbas Kreide');
  if (await open('tibba')) { await pick(/von selbst verblasst/); await t.frames(15); await t.shot('tibba_answer'); await t.endDialog(); }
  t.log('q_tibba', await q('q_tibba'), 'Funkenpulver', await inv('spark_powder'), 'Kreide', await inv('chalk_sigil'));
}
if (want('yaevis')) {
  await t.tp(A, 60, 40, 0.3); await t.frames(60); await t.shot('camp_with_fox');
  if (await open('yaevis')) { await pick(/suchtest du etwas/); await pick(/Ich nehme das Ufer/); await t.endDialog(); }
  t.log('q_yaevis', await q('q_yaevis'), 'missing', await flag('yaevis.fyra_missing'));
  await t.tp(A, 60, 40, 0.3); await t.frames(60); await t.shot('camp_without_fox');
  await use('chk.fyra_track1', 52.4, 57.6, 51.5, 58, 'q_yaevis.track1');
  await use('chk.fyra_track2', 50.4, 71.6, 49.5, 72, 'q_yaevis.track2');
  t.log('q_yaevis', await q('q_yaevis'));
  await t.tp(A, 57.6, 86.6, Math.atan2(56 - 57.6, 88 - 86.6)); await t.frames(40); await t.shot('snare_before');
  await use('chk.fyra_snare', 57.0, 87.1, 56, 88, 'q_yaevis.freed', 'Erst hinsetzen');
  await t.tp(A, 57.6, 86.6, Math.atan2(56 - 57.6, 88 - 86.6)); await t.frames(30); await t.shot('snare_after');
  if (await open('yaevis')) { await pick(/Fyra ist frei/); await t.frames(15); await t.shot('yaevis_home'); await t.endDialog(); }
  t.log('q_yaevis', await q('q_yaevis'), 'Eschenfuchs', await inv('amulet_fox'));
  await t.tp(A, 60, 40, 0.3); await t.frames(60); await t.shot('camp_fox_back');
}
if (want('lionora')) {
  if (await open('lionora')) { await pick(/der es gesehen hat/); await t.endDialog(); }
  await t.g(() => { const s = window.__game.debug.state(); s.world.flags['main.chronicle_read'] = true; s.world.flags['ruin.tablet_read'] = true; });
  await t.frames(30);
  if (await open('lionora')) { if (!(await has(/Chronik und die Steintafel/))) { await t.endDialog(); await t.frames(20); await open('lionora'); } await pick(/Chronik und die Steintafel/); await t.frames(15); await t.shot('lionora_two'); await t.endDialog(); }
  t.log('q_lionora', await q('q_lionora'));
}
await t.time(15 * 60 + 40); await t.frames(40);
t.log('15:40 Thorwall', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('thorwall'); return [n.x.toFixed(1), n.z.toFixed(1)]; })), 'Milo', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('milo'); return [n.x.toFixed(1), n.z.toFixed(1)]; })));
await t.tp(A, 30.5, 5.5, Math.atan2(34.5 - 30.5, 2 - 5.5)); await t.frames(50); await t.shot('bridge_scene');
await t.done();
