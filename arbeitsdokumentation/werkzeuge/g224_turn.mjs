// 2.24: im Gehen angesprochen – die Figur dreht sich zur Spielfigur (Bild), neutrale Begrüßung; dazu Schild mit weiblicher Volksform.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
const npc = (id) => t.g((i) => window.__game.debug.npc(i), id);
const dlg = () => t.g(() => window.__game.debug.dialog());
t.log('Version', await t.g(() => window.__game.version));
const greetWalking = async (id, label) => {
  for (let k = 0; k < 14; k++) {
    const n = await npc(id);
    if (!n.walking) { t.log(label, id, 'geht nicht mehr'); return false; }
    await t.g(([a, x, z]) => window.__game.debug.teleport(a, x, z, 0), [n.area, n.x - 1.0, n.z + 0.8]);
    await t.frames(2);
    await t.g((i) => { const g = window.__game; const m = g.debug.npc(i); g.debug.faceTowards(m.x, m.z); }, id);
    await t.frames(2);
    const hit = await t.g((i) => { const g = window.__game; const s = g.debug.selection(); if (s && s.id === 'npc:' + i && s.inRange && !s.blocked) { const b = g.debug.npc(i); g.debug.interact(); return { place: b.place, walking: b.walking }; } return null; }, id);
    if (hit) {
      await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 30000 }).catch(() => null);
      const d = await dlg();
      if (d) { await t.frames(50); const plate = await t.g(() => [document.querySelector('.dlg__name')?.textContent, document.querySelector('.dlg__sub')?.textContent].join(' | ')); t.log(`${label} ${id} @${hit.place ?? 'unterwegs'} → ${d.node} | Schild: ${plate} | ${d.text.slice(0, 120)}`); await t.shot(`dreht_sich_${id}`); await t.endDialog(); return true; }
    }
  }
  t.log(label, id, 'im Gehen nicht ansprechbar'); return false;
};
const waitWalking = (id) => t.page.waitForFunction((i) => { const n = window.__game.debug.npc(i); return n.walking && n.area === 'eichenfurt.exterior'; }, id, { timeout: 300000 }).then(() => true).catch(() => false);
await t.time(7.72 * 60); await t.frames(6);
if (await waitWalking('hilde')) await greetWalking('hilde', 'unterwegs:');
await t.time(8.47 * 60); await t.frames(6);
if (await waitWalking('tibba')) await greetWalking('tibba', 'unterwegs:');
// Aufforderung und Schild bei weiblichen Figuren am Platz
for (const [id, h] of [['brakka', 10], ['lionora', 13]]) {
  await t.time(h * 60); await t.frames(10);
  const n = await npc(id);
  await t.tp(n.area, n.x + 1.2, n.z + 0.5, 0); await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]); await t.frames(12);
  const sel = await t.g(() => { const s = window.__game.debug.selection(); return s && [s.id, s.label].join(' | '); });
  const prompt = await t.g(() => { const p = document.querySelector('.hud-prompt'); return p ? p.textContent.replace(/\s+/g, ' ').trim() : null; });
  t.log('Aufforderung', id, JSON.stringify(prompt), sel);
}
await t.done();
