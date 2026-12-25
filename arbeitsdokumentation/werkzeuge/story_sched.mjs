// 2.22: Die Geschichte verändert den Tageslauf – Yaevis’ Nachtwache am Mundloch, Allanon wartet dort vor der Wache.
// Dazu: Lionoras geteilte Antwort, Aldrics Zeile, Fußspuren aus der Nähe.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const npc = (id) => t.g((i) => { const n = window.__game.debug.npc(i); return n && [n.node, n.target, +n.x.toFixed(1), +n.z.toFixed(1), n.walking, n.area.replace('eichenfurt.', '')].join(' '); }, id);
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(6); return true; };
const cam = async (d) => { await t.g((x) => { const c = window.__game.cam; c.targetDistance = x; c.distance = x; }, d); };
// ohne Bedingung: gewohnter Tag
await t.time(22 * 60); await t.frames(30);
t.log('Yaevis 22:00 ohne Auftrag:', await npc('yaevis'));
await t.time(9 * 60 + 30); await t.frames(30);
t.log('Allanon 9:30 ohne Abmachung:', await npc('allanon'));
// Yaevis’ Nachtwache
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['yaevis.tracks_done'] = true; });
await t.time(22 * 60); await t.frames(40);
t.log('Yaevis 22:00 nach „Wer vor uns da war“:', await npc('yaevis'));
await t.tp(A, -38.2, -81.6, Math.PI + 0.4); await cam(3.4); await t.frames(60); await t.shot('yaevis_wache');
if (await t.talk('yaevis')) { await t.frames(30); await t.shot('yaevis_wache_gespraech'); await t.endDialog(); }
await t.time(1 * 60); await t.frames(30);
t.log('Yaevis 1:00:', await npc('yaevis'));
await t.time(20 * 60); await t.frames(30);
t.log('Yaevis 20:00 (Feuer):', await npc('yaevis'));
// Allanon wartet am Mundloch
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['thorwall.vigil_ready'] = true; s.quests.q_main = { status: 'active', stage: 'rest', journal: [] }; });
await t.time(10 * 60); await t.frames(40);
t.log('Allanon 10:00 nach der Abmachung:', await npc('allanon'));
await t.tp(A, -42.6, -87.6, Math.PI + 0.5); await t.frames(60); await t.shot('allanon_mundloch');
if (await t.talk('allanon')) { await t.frames(30); await pick(/als Erster hinunter/); await t.frames(20); await t.shot('allanon_mundloch_gespraech'); await t.endDialog(); }
await t.time(19 * 60); await t.frames(30);
t.log('Allanon 19:00 (Feuer):', await npc('allanon'));
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['main.heart_resting'] = true; });
await t.time(10 * 60); await t.frames(40);
t.log('Allanon 10:00 nach der Wache:', await npc('allanon'));
// echter Fußweg: Yaevis bricht um 21:30 vom Feuer auf
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['main.heart_resting'] = false; });
await t.time(21 * 60 + 24); await t.frames(30);
const y0 = await npc('yaevis');
await t.page.waitForFunction(() => window.__game.debug.state().world.minute >= 21 * 60 + 36, undefined, { timeout: 280000 }).catch(() => {});
t.log('Yaevis 21:24 →', y0, '| 21:36 →', await npc('yaevis'));
// Fußspuren aus der Nähe
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_tracks = { status: 'active', stage: 'read', journal: [] }; window.__game.world.syncState(s); });
await t.time(12 * 60); await t.frames(20);
await t.tp(A, -40.2, -84.6, Math.PI + 0.43); await cam(1.6); await t.frames(50); await t.shot('stiefel_nah');
await t.tp(A, -43.6, -90.6, Math.PI + 0.6); await t.frames(50); await t.shot('fuesse_nah');
await t.done();
