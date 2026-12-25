// Pelaios mittags im Lager: Gesprächskamera prüfen (Kopf der Spielfigur verdeckte ihn) + neue Spurmodelle + Schacht
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior', M = 'eichenfurt.mine';
const info = () => t.g(() => { const g = window.__game; const d = g.director ?? g.dialogDirector ?? g.dialogCam; const p = g.player; const n = g.debug.npc('pelaios'); const o = {}; if (d) { o.variant = d.variant; o.cur = d.cur; o.dist = d.dist; o.P = d.P && [d.P.x, d.P.y, d.P.z].map((v) => +v.toFixed(2)); o.N = d.N && [d.N.x, d.N.y, d.N.z].map((v) => +v.toFixed(2)); } o.player = p && [p.position.x, p.position.y, p.position.z].map((v) => +v.toFixed(2)); o.npc = n; o.cam = [g.graphics.camera.position.x, g.graphics.camera.position.y, g.graphics.camera.position.z].map((v) => +v.toFixed(2)); return o; });
for (const [h, m] of [[12, 5], [10, 0]]) {
  await t.time(h * 60 + m); await t.frames(40);
  if (await t.talk('pelaios')) { await t.frames(40); await t.shot(`pel_${h}`); t.log(`Pelaios ${h}:${m}`, JSON.stringify(await info())); await t.endDialog(); }
}
// Spurmodelle und Schacht aus der Nähe
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_tracks = { status: 'active', stage: 'read', journal: [] }; s.quests.q_shaft = { status: 'active', stage: 'find', journal: [] }; window.__game.world.syncState(s); });
await t.time(12 * 60); await t.frames(20);
const cam = async (d) => { await t.g((x) => { const c = window.__game.cam; c.targetDistance = x; c.distance = x; }, d); };
await t.tp(A, -43.85, -89.6, Math.PI + 0.6); await cam(2.2); await t.frames(40); await t.shot('spur_bare');
await t.tp(A, -36.0, -89.2, Math.PI + 0.5); await t.frames(40); await t.shot('spur_load');
await t.tp(A, -39.9, -83.6, Math.PI + 0.43); await t.frames(40); await t.shot('spur_boots');
await t.tp(A, -55.6, -111.2, -2.2); await t.frames(40); await t.shot('schacht_zu');
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['q_shaft.found'] = true; s.world.flags['q_shaft.roped'] = true; s.world.checks = s.world.checks ?? {}; s.world.checks['chk.air_shaft'] = { result: 'success' }; s.world.checks['chk.shaft_rope'] = { result: 'success' }; window.__game.world.syncState(s); });
await t.frames(30); await t.shot('schacht_offen');
await t.tp(M, 14, 15.6, Math.PI); await cam(3.2); await t.frames(50); await t.shot('schacht_unten');
await t.tp(M, 12.5, 18.0, 0); await t.frames(40); await t.shot('kerben2');
await t.done();
