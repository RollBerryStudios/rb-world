import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT);
const keys = () => t.g(() => window.__game.getSettings().keys);
// Einstellungen im Hauptmenü: Interagieren auf F legen, dann Schleichen auf F (Tausch)
await t.page.locator('button', { hasText: 'Einstellungen' }).first().click();
await t.page.waitForTimeout(1200);
const btn = (a) => t.page.locator(`.set__keybtn[data-action="${a}"]`).first();
await btn('interact').scrollIntoViewIfNeeded();
await btn('interact').click();
await t.page.waitForTimeout(300);
await t.shot('capture');
await t.page.keyboard.press('f');
await t.page.waitForTimeout(400);
t.log('nach F', JSON.stringify(await keys()));
// gesperrte Taste: F5 wird abgelehnt, Esc bricht ab und schließt das Fenster nicht
await btn('heal').click();
await t.page.keyboard.press('F5');
await t.page.waitForTimeout(300);
await btn('heal').click();
await t.page.keyboard.press('Escape');
await t.page.waitForTimeout(300);
t.log('Fenster noch offen', await t.page.locator('.set__keys').count(), 'heal', (await keys()).heal);
// Tausch: Rennen auf Q (liegt auf Heiltrank)
await btn('run').click();
await t.page.keyboard.press('q');
await t.page.waitForTimeout(400);
const k = await keys();
t.log('nach Tausch', k.run, k.heal);
await t.shot('keys_section');
await t.page.locator('button', { hasText: 'Fertig' }).first().click();
await t.page.waitForTimeout(500);
t.log('gespeichert', JSON.stringify(await t.g(() => JSON.parse(localStorage.getItem('eichenfurt.settings')).keys)).slice(0, 120));
// Im Spiel: E spricht nicht mehr an, F schon; Beschriftungen folgen
await t.newGame();
await t.time(12 * 60);
const n = await t.g(() => window.__game.debug.npc('aldric'));
let reached = false;
for (let i = 0; i < 8 && !reached; i++) {
  const a = (i * Math.PI) / 4;
  await t.tp(n.area, n.x + Math.sin(a) * 1.3, n.z + Math.cos(a) * 1.3, 0);
  await t.g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]);
  await t.frames(3);
  const sel = await t.g(() => window.__game.debug.selection());
  reached = !!(sel && sel.id === 'npc:aldric' && sel.inRange && sel.visible && !sel.blocked);
}
t.log('Aldric erreichbar', reached);
await t.frames(4);
t.log('Hinweis', await t.page.locator('.hud-prompt').first().innerText().catch(() => '?'));
t.log('HUD-Tasten', (await t.page.locator('.hud-keys').first().innerText()).replace(/\s+/g, ' '));
await t.shot('hud');
await t.page.keyboard.press('e');
await t.frames(6);
t.log('Dialog nach E', await t.g(() => !!window.__game.debug.dialog()));
await t.page.keyboard.press('f');
await t.page.waitForFunction(() => !!window.__game.debug.dialog(), undefined, { timeout: 30000 }).catch(() => undefined);
t.log('Dialog nach F', await t.g(() => !!window.__game.debug.dialog()));
await t.endDialog();
// Bewegung weiter mit W; Inventar auf I
const p0 = await t.g(() => window.__game.debug.player());
await t.page.keyboard.down('KeyW'); await t.frames(12); await t.page.keyboard.up('KeyW');
const p1 = await t.g(() => window.__game.debug.player());
t.log('bewegt', Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2));
await t.page.keyboard.press('F1');
await t.page.waitForTimeout(800);
await t.shot('help');
await t.done();
