import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.newGame();
await t.time(10 * 60);
const pick = async (re) => { const d = await t.g(() => window.__game.debug.dialog()); const o = d && d.options.find((x) => re.test(x.text)); t.log('Option', re.source, o ? 'ja' : 'NEIN: ' + (d ? d.options.map((x) => x.text).join(' | ').slice(0, 200) : 'kein Gespräch')); if (o) { await t.g((i) => window.__game.chooseDialogOption(i), o.index); await t.frames(8); } return !!o; };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending] : null; }, id);
await t.g(() => { window.__game.debug.state().world.flags['gundula.translated'] = true; });
await t.time(10 * 60 + 5); await t.frames(20);
if (await t.talk('ilvara')) { await t.frames(8); await pick(/damit der Vertrag wieder gilt/); await pick(/Ich bringe dir Feuer, Wort und Schrift/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_oath.status = 'completed'; s.quests.q_oath.ending = 'renewed'; s.world.flags['ilvara.oath_done'] = true; });
await t.time(10 * 60 + 20); await t.frames(30);
if (await t.talk('marek')) { await t.frames(8); t.log('vor Salz: Nachricht-Option', await t.g(() => window.__game.debug.dialog().options.some((x) => /Nachricht aus Hohenstein/.test(x.text)))); await pick(/nächsten Wagen ins Tal/); await pick(/Ich frage im Dorf nach/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_salt.status = 'completed'; s.quests.q_salt.ending = 'default'; });
if (await t.talk('marek')) { await t.frames(8); await pick(/Nachricht aus Hohenstein/); await t.endDialog(); }
t.log('q_reply', JSON.stringify(await q('q_reply')), 'Brief', await t.g(() => window.__game.debug.state().inventory.stacks.some((x) => x.id === 'archive_letter')));
if (await t.talk('gundula')) { await t.frames(8); await pick(/Brief aus dem Archiv für dich/); await t.frames(20); await t.shot('reply'); await t.endDialog(); }
t.log('nach Gundula', JSON.stringify(await q('q_reply')));
if (await t.talk('ilvara')) { await t.frames(8); await pick(/kennt einen zweiten Kreis/); await t.frames(10); await t.endDialog(); }
t.log('Ende', JSON.stringify(await q('q_reply')), 'Brief', await t.g(() => window.__game.debug.state().inventory.stacks.some((x) => x.id === 'archive_letter')));
await t.done();
