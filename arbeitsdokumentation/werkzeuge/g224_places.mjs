// 2.24: Tagespläne und Begrüßungen im Spiel – Plätze, Sitzen, Begrüßung am Ort und unterwegs, Runden ohne Überlappung.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const npc = (id) => t.g((i) => window.__game.debug.npc(i), id);
const look = async (id, dist = 3.2, ang = 0.6, shotName = null) => {
  const n = await npc(id);
  // Kamera: Spielfigur seitlich vor die Figur stellen und hinsehen
  await t.tp(n.area, n.x + Math.sin(ang) * dist, n.z + Math.cos(ang) * dist, 0);
  await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]);
  await t.frames(25);
  if (shotName) await t.shot(shotName);
  return n;
};
const greet = async (id, label) => {
  const n = await npc(id);
  if (!(await t.talk(id))) { t.log(label, id, 'NICHT ANSPRECHBAR', JSON.stringify(n)); return; }
  await t.frames(8);
  const d = await dlg();
  t.log(`${label} ${id} @${n.place ?? 'unterwegs'} [${n.activity}${n.walking ? ', geht' : ''}] → ${d.node}: ${d.text.slice(0, 150)}`);
  await t.endDialog();
};
// 1) Plätze und Begrüßungen (Zeitsprung stellt jeden an seinen Platz)
const CASES = [
  ['thorgrim', 12.5], ['thorgrim', 9], ['rosa', 9.4], ['rosa', 11], ['tilda', 9.4], ['hilde', 10], ['hilde', 16], ['brakk', 9], ['brakk', 15],
  ['wendel', 12.75], ['wendel', 10], ['wendel', 20.5], ['jasper', 20.5], ['jasper', 12.5], ['jasper', 8], ['oswin', 20.5], ['oswin', 10], ['mirella', 16], ['mirella', 10],
  ['elinor', 16.3], ['elinor', 10], ['aldric', 19.5], ['pip', 10], ['pip', 20.5], ['brakka', 18.4], ['brakka', 20.5], ['brakka', 10], ['vex', 12.5], ['vex', 15.5], ['vex', 18],
  ['alma', 10], ['alma', 20], ['tibba', 10], ['pelaios', 13], ['milo', 11], ['allanon', 12], ['thorwall', 16],
];
for (const [id, h] of CASES) { await t.time(h * 60); await t.frames(12); await greet(id, `${String(h).padStart(5)} Uhr`); }
// 2) Bilder: Sitzplätze und Stände
await t.time(9.4 * 60); await t.frames(20);
await t.tp(A, -3.5, 1.5, -Math.PI / 2); await t.g(() => window.__game.debug.faceTowards(-8.5, 5)); await t.frames(40); await t.shot('markt_stand1_rosa_tilda');
await t.time(10 * 60); await t.frames(20);
await t.tp(A, 4.0, 2.5, Math.PI / 2); await t.g(() => window.__game.debug.faceTowards(8.5, 6)); await t.frames(40); await t.shot('markt_stand2_hilde_milo');
t.log('10:00 hilde', JSON.stringify(await npc('hilde')), 'milo', JSON.stringify(await npc('milo')));
await t.time(9 * 60); await t.frames(20); await look('brakk', 3.4, Math.PI, 'brakk_lindenbank');
await t.time(12.75 * 60); await t.frames(20); await look('wendel', 3.2, Math.PI / 2 + 0.5, 'wendel_muehlklotz');
await t.g(() => { window.__game.debug.state().world.flags['till.freed'] = true; window.__game.world.syncState(window.__game.debug.state()); });
await t.time(19 * 60); await t.frames(30);
t.log('19:00 till', JSON.stringify(await npc('till')));
await look('till', 3.0, Math.PI, 'till_marktbank');
// 3) unterwegs: Thorgrim bricht um 11:30 zum Krug auf – unterwegs gibt es die neutrale Begrüßung
await t.time(11.47 * 60); await t.frames(10);
await t.page.waitForFunction(() => { const n = window.__game.debug.npc('thorgrim'); return n.walking && n.area === 'eichenfurt.exterior'; }, undefined, { timeout: 240000 }).catch(() => t.log('Thorgrim läuft nicht los'));
await greet('thorgrim', 'unterwegs');
await t.time(7.72 * 60); await t.frames(10);
await t.page.waitForFunction(() => { const n = window.__game.debug.npc('hilde'); return n.walking && n.area === 'eichenfurt.exterior'; }, undefined, { timeout: 240000 }).catch(() => t.log('Hilde läuft nicht los'));
await greet('hilde', 'unterwegs');
// 4) Runden über den Markt (12:45): kleinster Abstand zwischen zwei stehenden Figuren über eine Minute Spielzeit
await t.time(12.6 * 60); await t.frames(10);
await t.tp(A, 0, 14, Math.PI);
let minD = 99, who = '';
const ids = ['aldric', 'brakk', 'rhogar', 'till', 'tibba', 'pelaios', 'milo', 'hilde', 'tilda'];
const t0 = Date.now();
while (Date.now() - t0 < 150000) {
  const ps = await t.g((list) => list.map((id) => ({ id, ...window.__game.debug.npc(id) })), ids);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j];
    if (!a.present || !b.present || a.area !== b.area || a.walking || b.walking) continue;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < minD) { minD = d; who = `${a.id}@${a.node} / ${b.id}@${b.node}`; }
  }
  await t.page.waitForTimeout(1500);
}
t.log('Markt 12:36–: kleinster Abstand zweier stehender Figuren', minD.toFixed(2), 'm', who);
await t.shot('markt_mittag');
// 5) Rhogars Nachtstreife: kommt er an den Punkten an?
await t.time(20 * 60); await t.frames(10);
const seenNodes = new Set(); const t1 = Date.now();
while (Date.now() - t1 < 240000) { const n = await npc('rhogar'); if (!n.walking) seenNodes.add(n.node); await t.page.waitForTimeout(3000); }
t.log('Rhogar Streife (4 Minuten): erreichte Punkte', [...seenNodes].join(', '), '| Ort jetzt', JSON.stringify(await npc('rhogar')));
await t.done();
