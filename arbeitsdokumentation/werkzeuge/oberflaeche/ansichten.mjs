// Alle Ansichten der Oberfläche fotografieren.
// node ansichten.mjs <spiel.html|url> <zielordner> [breite] [höhe] [nur=menue,hud,…]   Teile: menue, erschaffen, hud, inventar,
// held, tagebuch, karte, hilfe, pause, staende, einst, frage, dialog, handel, kiste, schrift, stufe, meldung
// Mehrere Aufrufe mit verschiedenen Teilen dürfen zugleich laufen.
//   (Playwright wie in ../referenz/lib.mjs)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as L from '../referenz/lib.mjs';
const [url, out, w = '1920', h = '1080', only = ''] = process.argv.slice(2), want = only.replace(/^nur=/, '').split(',').filter(Boolean);
mkdirSync(out, { recursive: true });
const s = await L.open(url, { size: [+w, +h], quality: 'high' }), { page, g } = s;
const need = (n) => !want.length || want.some((x) => n.startsWith(x));
const shot = async (n, wait = 700) => { if (!need(n)) return; await page.waitForTimeout(wait); await page.screenshot({ path: join(out, `${n}.png`) }); console.log(n); };
const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(450); };
const btn = (t) => page.locator('button:visible', { hasText: t }).first();
const tryClick = async (t) => { const b = btn(t); if (await b.count()) { await b.click(); return true; } console.log('fehlt:', t); return false; };

await L.setQuality(s, 'high', { showHints: false });
await shot('menue_start', 1500);
if (need('erschaffen')) {
  await tryClick('Neues Spiel');
  await page.waitForFunction(() => window.__game.debug.mode() === 'creator', undefined, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const tabs = page.locator('.cr__tabs button'), n = await tabs.count();
  for (let i = 0; i < n; i++) { await tabs.nth(i).click(); await shot(`erschaffen_${i}`); }
  await page.reload(); await page.waitForFunction(() => window.__game && window.__game.debug.mode() === 'menu', undefined, { timeout: 60000 });
  await L.setQuality(s, 'high', { showHints: false });
}
await L.newGame(s);
await g(() => {
  const st = window.__game.debug.state();
  for (const [id, qty] of [['potion_heal_small', 2], ['bread', 3], ['fish_trout', 2], ['herb_moonwort', 4], ['old_coin', 3], ['gem_amber', 1], ['holy_water', 1], ['rope', 1], ['meal_pike', 1], ['candle', 2]]) st.inventory.stacks.push({ id, qty });
  st.inventory.gold = 135; st.player.hp = Math.max(5, st.player.hp - 9);
});
await L.place(s, { minute: 14 * 60, x: 0, z: 12, yaw: Math.PI }, 9000);
await shot('hud_markt');
for (const [k, n] of [['i', 'inventar'], ['c', 'held'], ['j', 'tagebuch'], ['m', 'karte'], ['F1', 'hilfe']]) { if (!need(n)) continue; await page.keyboard.press(k); await shot(n, 1500); await esc(); }
if (need('pause') || need('einst') || need('staende') || need('frage')) {
  await page.keyboard.press('Escape'); await shot('pause', 900);
  if (need('staende')) { await tryClick(/Speichern|Spielst/); await shot('staende'); await esc(); }
  if (need('einst')) { await tryClick('Einstellungen'); await page.waitForTimeout(500); const t = page.locator('.set__tabs button, .set-tabs button, [role=tab]:visible'), n = await t.count(); for (let i = 0; i < Math.max(1, n); i++) { if (n) await t.nth(i).click(); await shot(`einst_${i}`); } await esc(); }
  if (need('frage')) { await tryClick(/Hauptmenü/); await shot('frage'); await esc(); }
  await esc();
}
if (need('dialog') || need('handel')) {
  if (need('handel') && (await L.talk(s, 'oswin', 10 * 60))) {
    await shot('dialog_3', 1500);
    const d = await g(() => window.__game.debug.dialog()), o = d.options.find((x) => /Waren|kaufen|anzubieten|Angebot/i.test(x.text));
    if (o) { await g((i) => window.__game.chooseDialogOption(i), o.index); await shot('handel', 2000); await esc(); }
    for (let i = 0; i < 8 && (await g(() => window.__game.debug.mode())) === 'dialog'; i++) await esc();
  }
  if (need('dialog') && (await L.talk(s, 'berthold', 14 * 60))) {
    await shot('dialog_1', 1500);
    await g(() => { const d = window.__game.debug.dialog(); window.__game.chooseDialogOption(d.options.find((o) => o.enabled)?.index ?? 0); });
    await shot('dialog_2', 2500);
    for (let i = 0; i < 8 && (await g(() => window.__game.debug.mode())) === 'dialog'; i++) await esc();
  }
}
if (need('kiste') || need('schrift') || need('stufe') || need('meldung')) {
  await L.place(s, { minute: 14 * 60, x: 0, z: 12, yaw: Math.PI }, 3000);
  const ui = (fn, a) => g(fn, a);
  if (need('kiste')) { await ui(() => { const G = window.__game, st = G.debug.state(); const c = G.world.region.chests[0]; G.world.region.chests.length && G.ui.openContainer(c.id, c.name); return st && c.id; }); await shot('kiste', 900); await esc(); }
  if (need('schrift')) { await ui(() => { const G = window.__game, r = G.world.region.readables[0]; G.ui.openDocument(r.title, r.text, r.kind); }); await shot('schrift', 900); await esc(); }
  if (need('stufe')) { await ui(() => { window.__game.debug.state().character.hero.xp = 400; }); await page.waitForTimeout(400); await shot('stufe_hud'); await page.keyboard.press('l'); await shot('stufe', 900); await page.keyboard.press('ArrowRight'); await page.keyboard.press('1'); await shot('stufe_gewaehlt'); await esc(); }
  if (need('meldung')) {
    await ui(() => { const u = window.__game.ui; u.banner('Dämmerwald', 'Alter Forst östlich des Silberlaufs'); u.notify('Mondkraut aufgehoben.', 'item'); u.notify('Der Rucksack ist voll.', 'error'); u.notify('Halte Umschalt, um zu rennen. Das kostet Ausdauer.', 'hint'); });
    await shot('meldung_ort', 900); await page.waitForTimeout(6000);
    await ui(() => window.__game.ui.questEvent({ type: 'completed', quest: 'main.arrival', title: 'Ankunft in Eichenfurt', text: '', reward: { gold: 10, xp: 50, items: [{ id: 'bread', qty: 2 }] } }));
    await shot('meldung_auftrag', 900);
  }
}
console.log('Fehler', s.errors.length, s.errors.slice(0, 5).join(' | '), 'Netz', s.net.length);
await s.browser.close();
