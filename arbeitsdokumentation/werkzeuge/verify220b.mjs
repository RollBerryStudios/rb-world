// Nachprüfung 2.20, Teil 2 (Waldläufer): Schlinge über Naturkunde, Fyra wieder im Lager, Thorwall und Milo gehen zur Brücke.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (!o) { t.log('  FEHLT', re.source); return false; } await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); return true; };
const q = (id) => t.g((i) => { const x = window.__game.debug.state().quests[i]; return x ? [x.status, x.stage, x.ending].join('/') : 'null'; }, id);
await t.time(12 * 60); await t.frames(20);
if (await t.talk('yaevis')) { await t.frames(8); await pick(/suchtest du etwas/); await pick(/Ich nehme das Ufer/); await t.endDialog(); }
await t.g(() => { const s = window.__game.debug.state(); s.world.flags['q_yaevis.track1'] = true; s.world.flags['q_yaevis.track2'] = true; });
await t.frames(30);
await t.tp(A, 60, 40, 0.3); await t.frames(50); await t.shot('camp_fyra_gone');
t.log('q_yaevis', await q('q_yaevis'));
await t.tp(A, 57.0, 87.1, Math.atan2(56 - 57.0, 88 - 87.1)); await t.frames(10);
t.log('sel', JSON.stringify(await t.g(() => window.__game.debug.selection())).slice(0, 140));
await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500);
const b = t.page.locator('.ui button:visible', { hasText: 'Naturkunde' }).first(); t.log('Naturkunde-Knopf', await b.count()); if (await b.count()) await b.click();
const ok = await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_yaevis.freed'], undefined, { timeout: 280000 }).then(() => true).catch(() => false);
t.log('befreit', ok, 'q_yaevis', await q('q_yaevis'));
await t.tp(A, 58.6, 85.6, Math.atan2(56 - 58.6, 88 - 85.6)); await t.frames(40); await t.shot('snare_empty');
if (await t.talk('yaevis')) { await t.frames(8); await pick(/Fyra ist frei/); await t.endDialog(); }
t.log('q_yaevis', await q('q_yaevis'));
await t.tp(A, 60, 40, 0.3); await t.frames(60); await t.shot('camp_fyra_back');
// Weg zur Brücke in Echtzeit
await t.time(15 * 60 + 13); await t.frames(10); await t.tp(A, 44, 4.5, -1.5);
const pos = async (id) => { const n = await t.g((i) => window.__game.debug.npc(i), id); return `${n.x.toFixed(1)},${n.z.toFixed(1)}`; };
for (let i = 0; i < 9; i++) { await t.page.waitForTimeout(8000); t.log('Weg', i, 'Thorwall', await pos('thorwall'), 'Milo', await pos('milo'), await t.g(() => document.querySelector('.hud-clock, [class*="clock"]')?.textContent?.slice(0, 14) ?? '')); }
await t.done();
