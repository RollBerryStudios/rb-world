// 2.24: Oberfläche – abgeschnittene oder überlaufende Texte in allen Fenstern, bei drei Fenstergrößen.
import { start } from './lib.mjs';
const [URL, OUT, W = '1280', H = '720'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: 'Waldläufer', size: [Number(W), Number(H)], name: 'Maximiliane von Hohenstein' });
const TAG = `${W}x${H}`;
// Elemente mit Text, der nicht in sein Feld passt (abgeschnitten) oder aus dem Fenster ragt
const clipped = () => t.g(() => {
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  for (const e of document.querySelectorAll('body *')) {
    if (!(e instanceof HTMLElement) || e.offsetParent === null) continue;
    const own = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().length > 1);
    if (!own) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const label = `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}: „${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)}“`;
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible') out.push(`BREITE ${e.scrollWidth}>${e.clientWidth} ${label}`);
    if (e.scrollHeight > e.clientHeight + 2 && (cs.overflowY === 'hidden' || cs.overflowY === 'clip')) out.push(`HÖHE ${e.scrollHeight}>${e.clientHeight} ${label}`);
    if (r.right > vw + 1 || r.left < -1 || r.bottom > vh + 1 || r.top < -1) {
      // außerhalb des Fensters – nur melden, wenn kein rollbarer Vorfahr es erreichbar macht
      let p = e.parentElement, scroll = false;
      while (p) { const pc = getComputedStyle(p); if (/(auto|scroll)/.test(pc.overflowY + pc.overflowX)) { scroll = true; break; } p = p.parentElement; }
      if (!scroll) out.push(`AUSSERHALB (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}) ${label}`);
    }
  }
  return [...new Set(out)];
});
const report = async (name) => { const c = await clipped(); t.log(`${TAG} ${name}: ${c.length ? c.length + ' Befunde' : 'in Ordnung'}`); for (const x of c.slice(0, 14)) t.log('   ', x); await t.shot(`${TAG}_${name}`); };
// Heldenerstellung: alle Reiter
await t.openCreator();
await report('creator_start');
for (const tabName of ['Klasse', 'Hintergrund', 'Talent', 'Aussehen', 'Volk']) { if (await t.tab(tabName)) { await t.frames(4); await report('creator_' + tabName.toLowerCase()); } }
await t.finishCreator();
await t.g(() => {
  const s = window.__game.debug.state();
  for (const [id, qty] of [['potion_heal_small', 2], ['bread', 3], ['fish_trout', 2], ['herb_moonwort', 4], ['old_coin', 3], ['gem_amber', 1], ['holy_water', 1], ['rope', 1], ['candle', 2], ['rope_knotted', 1], ['lantern', 1], ['torch', 3], ['iron_ingot', 2], ['stew', 2], ['apple', 4]]) s.inventory.stacks.push({ id, qty });
  s.inventory.gold = 1350;
  s.player.hp = Math.max(5, s.player.hp - 9);
  // viele Aufträge zugleich: lange Listen im Tagebuch und im Auftragsfeld
  const Q = { q_mead: 'ask_ida', q_company: 'meet', q_wolves: 'find_den', q_ruin: 'investigate', q_letter: 'deliver', q_goblins: 'find_camp', q_wool: 'find_bell', q_tracks: 'read', q_year: 'sources', q_shaft: 'find', q_coal: 'gather', q_moonwort: 'collect', q_prisoner: 'search' };
  for (const [id, stage] of Object.entries(Q)) s.quests[id] = { status: 'active', stage, journal: [] };
  for (const id of ['thorwall', 'yaevis', 'allanon', 'berthold', 'rosa', 'aldric']) s.world.flags['met.' + id] = true;
});
await t.time(14 * 60);
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(10);
await report('hud');
for (const [key, name] of [['i', 'inventar'], ['c', 'held'], ['j', 'tagebuch'], ['m', 'karte']]) {
  await t.page.keyboard.press(key);
  await t.page.waitForTimeout(1800);
  await report(name);
  if (name === 'tagebuch' || name === 'held') {
    // weitere Reiter/Einträge anklicken, soweit vorhanden
    const tabs = await t.page.locator('.journal__tab, .jr__tab, .hero__tab, [role="tab"]').all();
    for (let i = 0; i < Math.min(tabs.length, 6); i++) { try { await tabs[i].click({ timeout: 1500 }); await t.page.waitForTimeout(700); await report(`${name}_reiter${i + 1}`); } catch { /* nicht klickbar */ } }
    const entries = await t.page.locator('.journal__quest, .jr__quest, .journal li, .quest-entry').all();
    for (let i = 0; i < Math.min(entries.length, 13); i++) { try { await entries[i].click({ timeout: 1500 }); await t.page.waitForTimeout(500); const c = await clipped(); if (c.length) { t.log(`${TAG} tagebuch Eintrag ${i + 1}: ${c.length} Befunde`); for (const x of c.slice(0, 6)) t.log('   ', x); await t.shot(`${TAG}_tagebuch_eintrag${i + 1}`); } } catch { /* */ } }
  }
  await t.page.keyboard.press('Escape');
  await t.page.waitForTimeout(700);
}
await t.page.keyboard.press('Escape');
await t.page.waitForTimeout(1200);
await report('pause');
await t.done();
