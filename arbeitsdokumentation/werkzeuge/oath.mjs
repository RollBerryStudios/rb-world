// „Was Hadmar versprach“ im Browser: Ilvara erscheint, drei Pfänder holen, Vertrag erneuern (Ende yielded).
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 260) : 'kein Gespräch')); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending] : null; }, id);
t.log('Ilvara vorher', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('ilvara'); return n ? n.present : null; })));
await t.g(() => { window.__game.debug.state().world.flags['gundula.translated'] = true; });
await t.time(10 * 60 + 5); await t.frames(30);
t.log('Ilvara nachher', JSON.stringify(await t.g(() => { const n = window.__game.debug.npc('ilvara'); return n ? [n.present, n.area, Math.round(n.x), Math.round(n.z)] : null; })));
if (await t.talk('ilvara')) { await t.frames(40); await t.shot('ilvara'); await pick(/damit der Vertrag wieder gilt/); await pick(/Ich bringe dir Feuer, Wort und Schrift/); await t.endDialog(); }
t.log('q_oath', JSON.stringify(await q('q_oath')));
if (await t.talk('gundula')) { await t.frames(8); await pick(/saubere Abschrift/); await t.endDialog(); }
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Der Wald verlangt Glut/); await t.frames(10); await pick(/etwas anderes|anderem/); await pick(/Meiler raucht nicht/); await pick(/Ich hole dir den Zunderschwamm/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_coal.status = 'completed'; s.quests.q_coal.ending = 'default'; });
if (await t.talk('ruprecht')) { await t.frames(8); await pick(/Der Wald verlangt Glut/); await t.endDialog(); }
await t.time(10 * 60 + 40);
if (await t.talk('aldric')) { await t.frames(8); await pick(/Hadmar hat einen Vertrag/); await t.frames(10); await t.endDialog(); }
t.log('Pfänder', JSON.stringify(await t.g(() => window.__game.debug.state().inventory.stacks.filter((x) => ['ember_pot', 'council_seal', 'oath_copy'].includes(x.id)).map((x) => x.id))), JSON.stringify(await q('q_oath')));
if (await t.talk('ilvara')) { await t.frames(8); await pick(/Erneuern wir den Vertrag/); await pick(/Der Hang gehört wieder dem Wald/); await t.frames(20); await t.shot('oath_done'); await t.endDialog(); }
t.log('Ende', JSON.stringify(await q('q_oath')), JSON.stringify(await t.g(() => { const s = window.__game.debug.state(); return [s.inventory.gold, s.inventory.stacks.filter((x) => x.id === 'amulet_leaf').length, s.inventory.stacks.filter((x) => ['ember_pot', 'council_seal', 'oath_copy'].includes(x.id)).length]; })));
// Lesestoff im Zollhaus
await t.tp('eichenfurt.tollhouse', -2.4, 1.6, -Math.PI / 2); await t.frames(10);
t.log('sel Zollbuch', JSON.stringify(await t.g(() => window.__game.debug.selection())));
await t.done();
