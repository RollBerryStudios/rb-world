// Folgeaufträge aus dem Rat (2.22): Wetterschacht (Milo/Pelaios), Mundloch (Yaevis/Aldric), Jahr dazwischen
// (Lionora/Thorwall/Tibba), Wache der Sieben am Sternenherz, Bericht bei Aldric.
import { start } from './lib.mjs';
const [URL, OUT, PART = 'all'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior', M = 'eichenfurt.mine';
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 400) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(6); return true; };
const has = async (re) => { const d = await dlg(); return !!(d && d.options.some((x) => re.test(x.text))); };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending].join('/') : 'null'; }, id);
const inv = (id) => t.g((i) => window.__game.debug.state().inventory.stacks.filter((x) => x.id === i).reduce((a, x) => a + (x.qty ?? 1), 0), id);
const flag = (f) => t.g((x) => !!window.__game.debug.state().world.flags[x], f);
const area = () => t.g(() => window.__game.world.active.id);
const resume = async () => { const b = t.page.locator('button:visible', { hasText: 'Fortsetzen' }).first(); if (await b.count()) { await b.click(); await t.frames(4); } };
const select = async (ar, id, x, z, tx, tz) => {
  let sel = null;
  for (const [dx, dz] of [[0, 0], [0.5, 0.4], [-0.5, 0.4], [0.4, -0.6], [-0.6, -0.4], [0, 0.8], [0, -0.5]]) {
    await t.tp(ar, x + dx, z + dz, Math.atan2(tx - x - dx, tz - z - dz)); await t.frames(6);
    sel = await t.g(() => window.__game.debug.selection());
    if (sel && sel.id && sel.id.includes(id) && sel.inRange) return true;
  }
  t.log('  NICHT WÄHLBAR', id, JSON.stringify(sel).slice(0, 200)); return false;
};
const use = async (ar, id, x, z, tx, tz, waitFlag, way) => {
  if (!(await select(ar, id, x, z, tx, tz))) return false;
  await t.page.keyboard.press('e'); await t.page.waitForTimeout(1300);
  const btns = await t.g(() => [...document.querySelectorAll('.ui button')].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim().slice(0, 60)).filter((x) => /\[/.test(x)));
  if (btns.length) { t.log('  Wege', JSON.stringify(btns)); const b = t.page.locator('.ui button:visible', { hasText: way ?? '[' }).first(); if (await b.count()) { await b.click(); await t.page.waitForTimeout(600); } }
  if (waitFlag) { const ok = await t.page.waitForFunction((f) => !!window.__game.debug.state().world.flags[f], waitFlag, { timeout: 280000 }).then(() => true).catch(() => false); t.log('  ', id, waitFlag, ok ? 'gesetzt' : 'NICHT gesetzt'); }
  await t.page.waitForTimeout(900);
  return true;
};
const portal = async (ar, id, x, z, tx, tz, target) => {
  if (!(await select(ar, id, x, z, tx, tz))) return false;
  const label = await t.g(() => { const s = window.__game.debug.selection(); return s && (s.label ?? s.text ?? ''); });
  await t.page.keyboard.press('e');
  const ok = await t.page.waitForFunction((a) => window.__game.world.active.id === a && !window.__game.transitioning, target, { timeout: 240000 }).then(() => true).catch(() => false);
  await t.frames(20);
  t.log('  Übergang', id, '„' + label + '“ →', await area(), ok ? 'ok' : 'FEHLGESCHLAGEN');
  return ok;
};
const done = (stage) => ({ status: 'completed', stage, ending: 'default', journal: [] });
await t.g((d) => { const s = window.__game.debug.state(); s.world.flags['thorwall.welcomed'] = true; s.quests.q_company = d[0]; s.quests.q_lionora = d[1]; s.quests.q_council = d[2]; }, [done('fire'), done('answer'), done('council')]);
await t.time(12 * 60); await t.frames(20);

// ── A: Wo die Luft zieht
t.log('== Wetterschacht');
await t.tp(A, -58, -109.5, Math.PI); await t.frames(40); await t.shot('shaft0_ohne_auftrag');
t.log('ohne Auftrag wählbar (soll nein):', JSON.stringify(await t.g(() => { const s = window.__game.debug.selection(); return s && s.id; })));
if (await t.talk('milo')) { await t.frames(8); await pick(/Wetterschacht suchen/); await t.frames(10); await t.shot('milo_shaft'); await pick(/Worauf achte ich/); await t.endDialog(); }
t.log('q_shaft', await q('q_shaft'));
await use(A, 'chk.air_shaft', -58, -111.4, -58, -113, 'q_shaft.found', '[Naturkunde]');
await t.frames(20); await t.tp(A, -57.2, -109.6, Math.PI + 0.25); await t.frames(40); await t.shot('shaft1_gefunden');
t.log('q_shaft', await q('q_shaft'), '· Abstieg ohne Seil wählbar (soll nein):', await t.g(() => { const s = window.__game.debug.selection(); return !!(s && s.id && s.id.includes('portal.mine_shaft')); }));
if (await t.talk('pelaios')) { await t.frames(8); await pick(/Milo braucht ein Seil/); await t.frames(10); await t.shot('pelaios_rope'); await t.endDialog(); }
t.log('Knotenseil', await inv('rope_knotted'), 'q_shaft', await q('q_shaft'));
await use(A, 'chk.shaft_rope', -56.5, -111.3, -56.8, -112.4, 'q_shaft.roped', '[Pelaios');
await t.frames(20); await t.tp(A, -57.2, -109.6, Math.PI + 0.25); await t.frames(40); await t.shot('shaft2_seil');
t.log('Knotenseil danach', await inv('rope_knotted'), 'q_shaft', await q('q_shaft'));
await portal(A, 'portal.mine_shaft', -58, -111.5, -58, -113, M);
await t.frames(30); await t.shot('vorkammer_ankunft');
await t.tp(M, 14, 15.2, Math.PI); await t.frames(40); await t.shot('vorkammer_schacht');
// Kerben in der Vorkammer (für „Das Jahr dazwischen“)
await use(M, 'chk.shift_marks', 12.35, 19.3, 12.35, 20.6, 'q_year.marks');
await t.tp(M, 12.6, 18.2, 0); await t.frames(40); await t.shot('kerben');
// die Mauer zur Schatzkammer ist von hier aus zu öffnen (ohne Felsbrocken)
t.log('Felsbrocken bewegt:', await flag('mine.boulder_moved'));
await select(M, 'chk.mine_loose_stones', 19.6, 15.0, 21, 15.0);
t.log('Mauer wählbar von der Vorkammer:', JSON.stringify(await t.g(() => { const s = window.__game.debug.selection(); return s && [s.id, s.inRange]; })));
await portal(M, 'portal.mine_shaft', 14, 12.9, 14, 11.9, A);
if (await t.talk('milo')) { await t.frames(8); await pick(/Das Seil hängt/); await t.frames(10); await t.shot('milo_done'); await t.endDialog(); }
t.log('q_shaft', await q('q_shaft'), 'Bernstein', await inv('gem_amber'));

// ── B: Wer vor uns da war
t.log('== Mundloch');
if (await t.talk('yaevis')) { await t.frames(8); await pick(/Mundloch lesen/); await pick(/Zeig mir, wie man eine Spur liest/); await t.frames(10); await t.shot('yaevis_lesson'); await t.endDialog(); }
await use(A, 'chk.mouth_tracks_in', -43.85, -90.4, -43.85, -91.57, 'q_tracks.in');
await t.frames(10); await t.shot('spur_gleis');
await use(A, 'chk.mouth_tracks_out', -36.96, -89.9, -36.96, -91.07, 'q_tracks.out');
await use(A, 'chk.mouth_tracks_boots', -40.6, -84.4, -40.6, -85.6, 'q_tracks.boots');
await t.frames(10); await t.shot('spur_stiefel');
t.log('q_tracks', await q('q_tracks'));
if (await t.talk('yaevis')) { await t.frames(8); await pick(/drei Spuren am Mundloch/); await t.frames(10); await t.shot('yaevis_told'); await t.endDialog(); }
t.log('q_tracks', await q('q_tracks'));
if (await t.talk('aldric')) { await t.frames(8); await pick(/nachts am Stollentor/); await t.frames(10); await t.shot('aldric_night'); await t.endDialog(); }
t.log('q_tracks', await q('q_tracks'));
if (await t.talk('yaevis')) { await t.frames(8); await pick(/gehören Aldric/); await t.frames(10); await t.endDialog(); }
t.log('q_tracks', await q('q_tracks'));

// ── C: Das Jahr dazwischen
t.log('== Jahr dazwischen');
if (await t.talk('lionora')) { await t.frames(8); await pick(/Jahr dazwischen/); await t.frames(10); await t.shot('lionora_year'); await pick(/Sag mir, wo ich suchen soll/); await t.endDialog(); }
t.log('q_year', await q('q_year'));
if (await t.talk('thorwall')) { await t.frames(8); t.log('  „Was fehlt noch“ angeboten:', await has(/Was fehlt noch/), '· „Wir wissen jetzt“ (soll nein):', await has(/Wir wissen jetzt/)); await pick(/Zwergenrunen/); await t.frames(10); await t.shot('thorwall_runes'); await t.endDialog(); }
if (await select('eichenfurt.townhall_upper', 'read.council_ledger', 0.4, 1.7, 0.8, 0.6)) { await t.page.keyboard.press('e'); await t.page.waitForTimeout(1800); await t.shot('ratsbuch'); t.log('  Ratsbuch gelesen, Flag', await flag('q_year.ledger')); await t.page.keyboard.press('Escape'); await t.frames(6); await resume(); }
if (await t.talk('tibba')) { await t.frames(8); await pick(/vor der Kammer gestanden/); await pick(/Durch die Sohlen/); await t.frames(10); await t.shot('tibba_year'); await t.endDialog(); }
t.log('q_year', await q('q_year'));
if (await t.talk('lionora')) { await t.frames(8); await pick(/drei Antworten/); await t.frames(10); await t.shot('lionora_answer'); await t.endDialog(); }
t.log('q_year', await q('q_year'));

// ── D: Wache der Sieben
t.log('== Wache');
if (await t.talk('thorwall')) { await t.frames(8); t.log('  ohne gesehenes Sternenherz: „Wir wissen jetzt“ (soll nein):', await has(/Wir wissen jetzt/), '· „Was fehlt noch“:', await has(/Was fehlt noch/)); await pick(/Was fehlt noch/); await t.frames(10); await t.shot('thorwall_fehlt'); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['main.chronicle_read'] = true; s.quests.q_main = { status: 'active', stage: 'prepare', journal: [] }; });
await t.time(19 * 60 + 40); await t.frames(40);
if (await t.talk('thorwall')) {
  await t.frames(8); await pick(/Wir wissen jetzt/); await t.frames(20); await t.shot('vigil1');
  await pick(/Weiter zuhören/); await t.frames(20); await t.shot('vigil2');
  await pick(/Weiter zuhören/); await t.frames(20); await t.shot('vigil3');
  await pick(/Dann halten wir Wache/); await t.frames(20); await t.shot('vigil4'); await t.endDialog();
}
await t.frames(30);
t.log('thorwall.vigil_ready', await flag('thorwall.vigil_ready'), 'main.ready', await flag('main.ready'), 'q_main', await q('q_main'));
if (await t.talk('allanon')) { await t.frames(8); await pick(/als Erster hinunter/); await t.frames(10); await t.shot('allanon_first'); await t.endDialog(); }
await use(M, 'main.star_heart', 23.4, 13.9, 21.85, 13.75, 'main.heart_resting', '[Wache');
await t.frames(30); await t.shot('sternenherz_ruht');
t.log('main.end.vigil', await flag('main.end.vigil'), 'q_main', await q('q_main'));
await t.time(11 * 60); await t.frames(20);
if (await t.talk('aldric')) { await t.frames(8); await pick(/Acht Nächte/); await t.frames(20); await t.shot('aldric_report'); await pick(/Zeig her/); await t.page.waitForTimeout(2500); await t.shot('chronik'); }
t.log('q_main', await q('q_main'));
await t.done();
