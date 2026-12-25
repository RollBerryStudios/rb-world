import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer' });
await t.newGame();
const A = 'eichenfurt.exterior';
const cam = async (tag) => t.log(tag, await t.g(() => { const c = window.__game.cam; return c ? JSON.stringify({ target: +c.targetDistance.toFixed(2), dist: +c.distance.toFixed(2), max: +c.maxDistance.toFixed(2) }) : 'kein cam'; }));
const dlg = () => t.g(() => window.__game.debug.dialog());
const pick = async (re) => { const d = await dlg(); const o = d && d.options.find((x) => re.test(x.text)); if (o) { await t.g((k) => window.__game.chooseDialogOption(k), o.index); await t.frames(8); } return !!o; };
await cam('start');
await t.time(12 * 60); await t.frames(20); await cam('nach setTime');
if (await t.talk('thorwall')) { await t.frames(8); await cam('im Gespräch (Schmiede)'); await pick(/Fuge an der Brücke/); await pick(/Abgemacht/); await t.endDialog(); }
await t.frames(10); await cam('nach Gespräch in der Schmiede');
await t.tp(A, 34.6, 3.2, 1.5); await t.frames(20); await cam('draußen an der Brücke');
await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500); await cam('nach E (gesperrt)');
await t.page.keyboard.press('Escape'); await t.frames(5); await cam('nach Esc');
const cont = t.page.locator('.ui button:visible', { hasText: 'Fortsetzen' }).first(); if (await cont.count()) { await cont.click(); await t.frames(4); await cam('nach Fortsetzen'); }
if (await t.talk('milo')) { await t.frames(8); await pick(/Fuge an der Brücke öffnet/); await t.endDialog(); }
await t.frames(10); await cam('nach Milo');
await t.tp(A, 34.6, 3.2, 1.5); await t.frames(10);
await t.page.keyboard.press('e'); await t.page.waitForTimeout(1500);
const b = t.page.locator('.ui button:visible', { hasText: 'Milos Griff' }).first(); if (await b.count()) { await b.click(); await t.page.waitForTimeout(500); }
await cam('nach Klick auf Weg');
await t.page.waitForFunction(() => !!window.__game.debug.state().world.flags['q_thorwall.opened'], undefined, { timeout: 120000 }).catch(() => {});
await t.frames(10); await cam('nach Weltaktion');
if (await t.talk('brakk')) { await t.frames(8); await pick(/Kiepe hast/); await t.page.waitForTimeout(1500); await cam('Handel offen'); await t.page.keyboard.press('Escape'); await t.frames(4); await t.endDialog(); }
await t.frames(10); await cam('nach Handel');
await t.tp(A, 60, 40, 0.3); await t.frames(20); await cam('Lager');
await t.done();
