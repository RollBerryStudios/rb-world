// Controller im Browser: Gamepad vortäuschen – Bewegung, Kamera, Menü, Gespräch mit Steuerkreuz und A.
import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Kämpfer' });
await t.page.evaluate(() => { window.__pad = { id: 'Testpad (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad]; });
const pad = (axes, btns = []) => t.page.evaluate(([a, b]) => { window.__pad.axes = a; window.__pad.buttons.forEach((x, i) => { x.pressed = b.includes(i); x.value = x.pressed ? 1 : 0; }); }, [axes, btns]);
await t.newGame();
await t.time(10 * 60);
await t.tp('eichenfurt.exterior', 0, 30, Math.PI); await t.frames(10);
const pos = () => t.g(() => { const p = window.__game.debug.player(); return [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]; });
const p0 = await pos();
await pad([0, -1, 0, 0]); await t.frames(40); await pad([0, 0, 0, 0]); await t.frames(5);
const p1 = await pos();
t.log('Stick vor', JSON.stringify([p0, p1]));
const yaw0 = await t.g(() => window.__game.debug.info().camYaw ?? null);
await pad([0, 0, 1, 0]); await t.frames(30); await pad([0, 0, 0, 0]); await t.frames(3);
const p2 = await pos();
await pad([0, -1, 0, 0]); await t.frames(40); await pad([0, 0, 0, 0]); await t.frames(5);
const p3 = await pos();
t.log('nach Kameradrehung vor', JSON.stringify([p2, p3]), 'camYaw', JSON.stringify(yaw0));
// Start öffnet das Menü, B schließt es
await pad([0, 0, 0, 0], [9]); await t.frames(4); await pad([0, 0, 0, 0]); await t.page.waitForTimeout(900);
t.log('Menü offen', await t.g(() => !!document.querySelector('.ui-has-modal')));
await pad([0, 0, 0, 0], [1]); await t.frames(4); await pad([0, 0, 0, 0]); await t.page.waitForTimeout(900);
t.log('Menü zu', await t.g(() => !document.querySelector('.ui-has-modal')));
// Gespräch: A spricht an, Steuerkreuz wählt, A bestätigt
const n = await t.g(() => window.__game.debug.npc('berthold'));
let talking = false;
for (let k = 0; k < 8 && !talking; k++) { const a = (k * Math.PI) / 4; await t.tp(n.area, n.x + Math.sin(a) * 1.3, n.z + Math.cos(a) * 1.3, 0); await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]); await t.frames(3); const sel = await t.g(() => window.__game.debug.selection()); if (sel && sel.id === 'npc:berthold' && sel.inRange && !sel.blocked) { await pad([0, 0, 0, 0], [0]); await t.frames(4); await pad([0, 0, 0, 0]); await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 30000 }).catch(() => {}); talking = await t.g(() => !!window.__game.debug.dialog()); } }
t.log('Gespräch per A', talking);
if (talking) {
  await t.frames(30);
  const before = await t.g(() => window.__game.debug.dialog().node);
  await pad([0, 0, 0, 0], [13]); await t.frames(4); await pad([0, 0, 0, 0]); await t.frames(4);
  await pad([0, 0, 0, 0], [0]); await t.frames(4); await pad([0, 0, 0, 0]); await t.frames(20);
  t.log('Knoten', JSON.stringify([before, await t.g(() => { const d = window.__game.debug.dialog(); return d ? d.node : null; })]));
  await t.endDialog();
}
await t.done();
