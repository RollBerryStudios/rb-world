// 2.24: unterwegs angesprochen (neutrale Begrüßung), Runden über den Markt ohne Überlappung, Rhogars Nachtstreife.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const npc = (id) => t.g((i) => window.__game.debug.npc(i), id);
// Figur im Gehen ansprechen: vor sie stellen und im selben Schritt auslösen, solange sie in Reichweite ist
const greetWalking = async (id, label) => {
  for (let k = 0; k < 14; k++) {
    const n = await npc(id);
    if (!n.walking) { t.log(label, id, 'geht nicht mehr:', JSON.stringify(n)); return false; }
    await t.g(([a, x, z]) => window.__game.debug.teleport(a, x, z, 0), [n.area, n.x + 0.9, n.z + 0.9]);
    await t.frames(2);
    const ok = await t.g((i) => { const g = window.__game; const m = g.debug.npc(i); g.debug.faceTowards(m.x, m.z); return true; }, id);
    await t.frames(2);
    const hit = await t.g((i) => { const g = window.__game; const s = g.debug.selection(); if (s && s.id === 'npc:' + i && s.inRange && !s.blocked) { const before = g.debug.npc(i); g.debug.interact(); return { place: before.place, walking: before.walking }; } return null; }, id);
    if (hit) {
      await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 30000 }).catch(() => null);
      const d = await dlg();
      if (d) { t.log(`${label} ${id} @${hit.place ?? 'unterwegs'}${hit.walking ? ' (geht)' : ''} → ${d.node}: ${d.text.slice(0, 170)}`); await t.shot(`unterwegs_${id}`); await t.endDialog(); return true; }
    }
  }
  t.log(label, id, 'im Gehen nicht ansprechbar');
  return false;
};
const waitWalking = (id) => t.page.waitForFunction((i) => { const n = window.__game.debug.npc(i); return n.walking && n.area === 'eichenfurt.exterior'; }, id, { timeout: 300000 }).then(() => true).catch(() => false);
// 1) Thorgrim bricht um 19:00 zum Krug auf
await t.time(18.97 * 60); await t.frames(6);
if (await waitWalking('thorgrim')) await greetWalking('thorgrim', 'abends auf dem Weg zum Krug:'); else t.log('Thorgrim läuft nicht los', JSON.stringify(await npc('thorgrim')));
// 2) Hilde bricht um 7:45 zum Markt auf
await t.time(7.72 * 60); await t.frames(6);
if (await waitWalking('hilde')) await greetWalking('hilde', 'morgens auf der Landstraße:'); else t.log('Hilde läuft nicht los', JSON.stringify(await npc('hilde')));
// 3) Rosa geht um 8:45 zum Markt
await t.time(8.72 * 60); await t.frames(6);
if (await waitWalking('rosa')) await greetWalking('rosa', 'auf dem Weg zum Markt:'); else t.log('Rosa läuft nicht los', JSON.stringify(await npc('rosa')));
// 4) Runden über den Markt: kleinster Abstand zweier stehender Figuren; Aldric auf der Runde auch im Gehen „am Markt“
await t.time(12.6 * 60); await t.frames(10);
await t.tp(A, 0, 14, Math.PI);
let minD = 99, who = '';
const ids = ['aldric', 'brakk', 'rhogar', 'till', 'tibba', 'pelaios', 'milo', 'hilde', 'tilda'];
await t.g(() => { window.__game.debug.state().world.flags['till.freed'] = true; window.__game.world.syncState(window.__game.debug.state()); });
await t.time(12.6 * 60); await t.frames(10);
const stops = {};
const t0 = Date.now();
while (Date.now() - t0 < 170000) {
  const ps = await t.g((list) => list.map((id) => ({ id, ...window.__game.debug.npc(id) })), ids);
  for (const p of ps) if (p.present && !p.walking) (stops[p.id] ??= new Set()).add(p.node);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j];
    if (!a.present || !b.present || a.area !== b.area || a.walking || b.walking) continue;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < minD) { minD = d; who = `${a.id}@${a.node} / ${b.id}@${b.node}`; }
  }
  await t.page.waitForTimeout(1200);
}
t.log('Markt ab 12:36 Uhr, knapp drei Minuten: kleinster Abstand zweier stehender Figuren', minD.toFixed(2), 'm –', who);
t.log('  Haltepunkte:', Object.entries(stops).map(([k, v]) => `${k}: ${[...v].join(',')}`).join(' | '));
t.log('  Aldric jetzt', JSON.stringify(await npc('aldric')));
await t.shot('markt_mittag');
if (await waitWalking('aldric')) await greetWalking('aldric', 'auf der Marktrunde im Gehen:');
// 5) Rhogars Nachtstreife: kommt er an den Punkten an und bleibt dort stehen?
await t.time(20 * 60); await t.frames(10);
const seenNodes = []; const t1 = Date.now();
while (Date.now() - t1 < 300000) { const n = await npc('rhogar'); if (!n.walking && seenNodes[seenNodes.length - 1] !== n.node) seenNodes.push(n.node); await t.page.waitForTimeout(2500); }
t.log('Rhogar ab 20:00 Uhr (fünf Minuten): Haltepunkte der Reihe nach', seenNodes.join(' → '), '| jetzt', JSON.stringify(await npc('rhogar')));
await greetWalking('rhogar', 'auf Streife im Gehen:');
await t.done();
