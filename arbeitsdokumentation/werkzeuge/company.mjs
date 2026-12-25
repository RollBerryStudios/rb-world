// Auftrag „Sieben am Feuer“ von Anfang bis Ende.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 300) : 'kein Gespräch')); if (o) { await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); } return !!o; };
const q = () => t.g(() => { const x = window.__game.debug.state().quests.q_company; return x ? [x.status, x.stage, x.ending] : null; });
const inv = (id) => t.g((i) => { const s = window.__game.debug.state().inventory.stacks.find((x) => x.id === i); return s ? s.qty : 0; }, id);
await t.time(12 * 60); await t.frames(30);
if (await t.talk('thorwall')) { await t.frames(10); await pick(/Ihr seid zu siebt/); await pick(/Abgemacht/); await t.endDialog(); }
t.log('nach Annahme', JSON.stringify(await q()));
let n = 0;
for (const id of ['tibba', 'pelaios', 'milo', 'lionora', 'allanon', 'yaevis']) {
  if (await t.talk(id)) { await t.frames(8); await t.endDialog(); await t.frames(6); n++; }
  t.log(id, JSON.stringify(await q()));
  if (n === 3) { await t.page.keyboard.press('j'); await t.frames(30); await t.shot('journal'); await t.page.keyboard.press('Escape'); await t.frames(6); }
}
if (await t.talk('thorwall')) { await t.frames(8); await pick(/Ich kenne jetzt alle sieben/); t.log('mittags', (await t.g(() => window.__game.debug.dialog().text)).slice(0, 80)); await t.endDialog(); }
t.log('mittags', JSON.stringify(await q()), 'Münze', await inv('amulet_company'));
await t.time(19 * 60 + 30); await t.frames(40);
if (await t.talk('thorwall')) { await t.frames(8); await pick(/Ich kenne jetzt alle sieben/); await t.frames(25); await t.shot('welcome'); t.log('abends', (await t.g(() => window.__game.debug.dialog().text)).slice(0, 80)); await t.endDialog(); }
t.log('Ende', JSON.stringify(await q()), 'Münze', await inv('amulet_company'));
t.log('anlegen', JSON.stringify(await t.g(() => window.__game.equip('amulet_company'))));
await t.frames(80);
await t.tp('eichenfurt.exterior', 64, 49.6, Math.PI); await t.frames(50); await t.shot('fire_circle');
await t.done();
