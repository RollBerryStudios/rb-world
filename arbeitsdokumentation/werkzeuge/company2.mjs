// Sieben Gefährten nach dem Spielleitfaden: erste Reaktionen, Themen, Auftrag von Anfang bis Ende, Vertrauensfragen.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source, '|', d ? d.options.map((x) => x.text).join(' | ').slice(0, 260) : 'kein Gespräch'); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); const n = await dlg(); t.log('  →', re.source, '::', n ? n.text.slice(0, 95) : '(Ende)'); return true; };
const q = () => t.g(() => { const x = window.__game.debug.state().quests.q_company; return x ? [x.status, x.stage, x.ending] : null; });
const inv = (id) => t.g((i) => { const s = window.__game.debug.state().inventory.stacks.find((x) => x.id === i); return s ? s.qty : 0; }, id);
const open = async (id, shot) => { if (!(await t.talk(id))) return false; await t.frames(12); const d = await dlg(); t.log(id.toUpperCase(), '::', d.text.slice(0, 110)); if (shot) { await t.frames(20); await t.shot(shot); } return true; };
await t.time(12 * 60); await t.frames(30);
if (await open('thorwall', 'thorwall')) { await pick(/Vorsteher Aldric/); await pick(/etwas anderes/); await pick(/Was erwartest du/); await pick(/Abgemacht/); await pick(/etwas anderes/); await pick(/Zwergenkleriker/); await t.endDialog(); }
t.log('Auftrag', JSON.stringify(await q()));
if (await open('tibba')) { await pick(/Was willst du von den Leuten/); await pick(/etwas anderes/); await pick(/einen Augenblick still/); t.log('  Vertrauensfrage sichtbar (soll nein):', await t.g(() => window.__game.debug.dialog().options.some((x) => /Warum warst du so still/.test(x.text)))); await t.endDialog(); }
if (await open('pelaios')) { await pick(/Was tust du da/); await pick(/etwas anderes/); await pick(/traut man dir nicht/); await pick(/für einen Dieb gehalten/); t.log('  Junge-Option (soll nein):', await t.g(() => window.__game.debug.dialog().options.some((x) => /Junge/.test(x.text)))); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.quests.q_prisoner = { status: 'active', stage: (window.__game.debug.questStages ? '' : s.quests.q_prisoner?.stage) || 'find', journal: [] }; });
if (await open('pelaios')) { await pick(/Junge aus dem Dorf/); await t.frames(15); await t.shot('pelaios_boy'); await t.endDialog(); }
if (await open('milo')) { await pick(/den ganzen Tag/); await pick(/feststeckt/); await pick(/etwas anderes/); const b0 = await inv('glass_bead'); await pick(/in der Hand/); t.log('  Glasperle', b0, '→', await inv('glass_bead')); await t.frames(15); await t.shot('milo_bead'); await pick(/etwas anderes/); t.log('  Perle erneut angeboten (soll nein):', await t.g(() => window.__game.debug.dialog().options.some((x) => /in der Hand/.test(x.text)))); await pick(/alles im Blick/); await t.endDialog(); }
if (await open('lionora')) { await pick(/wichtige Frage/); await pick(/etwas anderes/); await pick(/beibringen/); await pick(/kälter/); await pick(/etwas anderes/); await pick(/Lernst du selbst/); await t.endDialog(); }
if (await open('allanon')) { await pick(/packst an/); await pick(/etwas anderes/); await pick(/lernst du/); await t.endDialog(); }
if (await open('yaevis')) { await pick(/andere übersehen/); await pick(/etwas anderes/); await pick(/Fuchs im Lager/); await pick(/etwas anderes/); await pick(/Bogen hältst/); await pick(/ersten Bogen/); await pick(/zugesehen/); await t.frames(15); await t.shot('yaevis_sylthari'); await t.endDialog(); }
t.log('Auftrag', JSON.stringify(await q()));
if (await open('thorwall')) { await pick(/Ich kenne jetzt alle sieben/); await t.endDialog(); }
await t.time(19 * 60 + 30); await t.frames(40);
if (await open('lionora', 'lionora_moon')) { await t.endDialog(); }
if (await open('thorwall')) { await pick(/Ich kenne jetzt alle sieben/); await t.frames(20); await t.shot('welcome'); await t.endDialog(); }
t.log('Ende', JSON.stringify(await q()), 'Münze', await inv('amulet_company'));
if (await open('tibba')) { await pick(/einen Augenblick still/); await pick(/Warum warst du so still/); await t.frames(15); await t.shot('tibba_queen'); await pick(/etwas anderes/); t.log('  Pausen-Option nach dem Anvertrauen (soll nein):', await t.g(() => window.__game.debug.dialog().options.some((x) => /Augenblick still/.test(x.text)))); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['wolves.calmed'] = true; });
if (await open('allanon')) { await pick(/besänftigt/); await t.endDialog(); }
await t.done();
