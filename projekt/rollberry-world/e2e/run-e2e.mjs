// Browser-Ende-zu-Ende-Test für „Die Chroniken von Eichenfurt“.
// Startet `vite preview` (dist/ muss gebaut sein) oder nutzt E2E_URL und spielt das Spiel mit echter
// Tastatur-/Mauseingabe und der Spiel-API (window.__game) durch.
//
//   npm run build && npm run e2e
//   E2E_URL=http://localhost:5173/ npm run e2e      (gegen den Dev-Server)
//   E2E_SHOTS=./e2e-shots npm run e2e                 (Screenshots speichern)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright fehlt. Bitte installieren: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const SHOTS = process.env.E2E_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ALL_RACES = ['human', 'high_elf', 'wood_elf', 'dwarf', 'halfling', 'gnome', 'half_elf', 'orc', 'tiefling', 'dragonborn'];
// E2E_RACES=human,orc begrenzt die Rassenprüfung (schnellere Iterationen); Standard: alle zehn
const RACES = process.env.E2E_RACES ? process.env.E2E_RACES.split(',').filter((r) => ALL_RACES.includes(r)) : ALL_RACES;
const [VW, VH] = (process.env.E2E_VIEWPORT || '960x540').split('x').map(Number);
const RACE_NAMES = { human: 'Mensch', high_elf: 'Hochelf', wood_elf: 'Waldelf', dwarf: 'Zwerg', halfling: 'Halbling', gnome: 'Gnom', half_elf: 'Halbelf', orc: 'Ork', tiefling: 'Tiefling', dragonborn: 'Drachengeborener' };

let server = null;
let url = process.env.E2E_URL;
if (!url) {
  url = 'http://localhost:4179/';
  server = spawn('npx', ['vite', 'preview', '--port', '4179', '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32' });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) break;
    } catch {
      /* warten */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

const results = [];
const errors = [];
let page;
const t0 = Date.now();

function log(...a) {
  console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
}
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    log('✔', name);
  } catch (e) {
    results.push({ name, ok: false, err: String(e?.message ?? e) });
    log('✘', name, '→', e?.message ?? e);
    await shot(`FAIL_${name.replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}`);
  }
}
function assert(c, msg) {
  if (!c) throw new Error(msg);
}
const g = (fn, arg) => page.evaluate(fn, arg);
async function shot(name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}
async function frames(n = 3) {
  const start = await g(() => window.__game.debug.info().frame);
  await page.waitForFunction((s) => window.__game.debug.info().frame >= s, start + n, { timeout: 120000 });
}
async function waitFor(fn, arg, timeout = 120000) {
  await page.waitForFunction(fn, arg, { timeout, polling: 200 });
}
const S = () => g(() => window.__game.debug.state());

async function teleport(area, x, z, yaw = 0) {
  await g(([a, x, z, y]) => window.__game.debug.teleport(a, x, z, y), [area, x, z, yaw]);
  await frames(3);
}
async function setTime(min) {
  await g((m) => window.__game.debug.setTime(m), min);
  await frames(2);
}
async function press(key) {
  await page.keyboard.press(key);
  await frames(2);
}

/** Offene Fenster schließen (Esc), bis die Spielsteuerung wieder frei ist */
async function ensureFree() {
  for (let i = 0; i < 6; i++) {
    const blocked = await g(() => window.__ui_blocking());
    const dlg = await g(() => !!window.__game.debug.dialog());
    if (!blocked && !dlg) return;
    await page.keyboard.press('Escape');
    await frames(1);
  }
}

/** Zum NPC gehen (Teleport daneben), ansprechen per Taste E, Dialog muss sich öffnen */
async function talk(npc) {
  await ensureFree();
  const n = await g((id) => window.__game.debug.npc(id), npc);
  assert(n && n.present, `${npc} nicht anwesend`);
  const ang = Math.random() * Math.PI * 2;
  let ok = false;
  for (const d of [1.3, 1.0, 1.7]) {
    for (let k = 0; k < 6 && !ok; k++) {
      const a = ang + (k * Math.PI) / 3;
      await teleport(n.area, n.x + Math.sin(a) * d, n.z + Math.cos(a) * d, 0);
      await g(([x, z]) => window.__game.debug.faceTowards(x, z), [n.x, n.z]);
      await frames(3);
      const sel = await g(() => window.__game.debug.selection());
      if (sel && sel.id === `npc:${npc}` && sel.inRange && sel.visible && !sel.blocked) ok = true;
    }
    if (ok) break;
  }
  assert(ok, `${npc} nicht ansprechbar`);
  await page.keyboard.press('e');
  await waitFor(() => !!window.__game.debug.dialog(), undefined, 30000);
}
/** part: Textteil oder Liste alternativer Textteile (je nach Vorgeschichte bietet ein Dialog andere Einstiege) */
async function choose(part) {
  const d = await g(() => window.__game.debug.dialog());
  assert(d, `kein Dialog offen (suche „${part}“)`);
  const parts = Array.isArray(part) ? part : [part];
  const o = parts.map((p) => d.options.find((x) => x.enabled && x.text.includes(p))).find(Boolean);
  assert(o, `Option „${part}“ fehlt: ${d.options.map((x) => x.text).join(' | ')}`);
  // Klick auf die Schaltfläche der Dialogoption (echte UI)
  const btn = page.locator('button', { hasText: o.text }).first();
  if (await btn.count()) await btn.click();
  else await g((i) => window.__game.chooseDialogOption(i), o.index);
  await frames(2);
}
async function say(npc, ...parts) {
  await talk(npc);
  for (const p of parts) await choose(p);
  await endDialog();
}
async function endDialog() {
  await ensureFree();
}
const stage = async (q) => g((q) => { const s = window.__game.debug.state(); const x = s.quests[q]; return x ? `${x.status}:${x.stage}` : 'notStarted:'; }, q);
const gold = async () => g(() => window.__game.debug.state().inventory.gold);
const count = async (id) => g((id) => { const s = window.__game.debug.state(); return s.inventory.stacks.filter((x) => x.id === id).reduce((a, b) => a + b.qty, 0) + Object.values(s.inventory.equipment).filter((x) => x === id).length; }, id);
const flag = async (f) => g((f) => window.__game.debug.flag(f), f);

/** Pickup über echte Interaktion (Taste E) aufnehmen */
async function pickup(id, x, z) {
  await ensureFree();
  for (const [dx, dz] of [[0, 1.2], [1.2, 0], [0, -1.2], [-1.2, 0]]) {
    await teleport('eichenfurt.exterior', x + dx, z + dz);
    await g(([x, z]) => window.__game.debug.faceTowards(x, z), [x, z]);
    await frames(3);
    const sel = await g(() => window.__game.debug.selection());
    if (sel && sel.id === `pickup:${id}` && sel.inRange && sel.visible) {
      await press('e');
      return;
    }
  }
  throw new Error(`Aufsammelobjekt ${id} nicht erreichbar`);
}

/** Objekt (Sonderobjekt/Lesbares/Tür) über Taste E nutzen */
async function useObject(selId, area, x, z, approach = 1.4) {
  await ensureFree();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    await teleport(area, x + Math.sin(a) * approach, z + Math.cos(a) * approach);
    await g(([x, z]) => window.__game.debug.faceTowards(x, z), [x, z]);
    await frames(3);
    const sel = await g(() => window.__game.debug.selection());
    if (sel && sel.id === selId && sel.inRange && sel.visible) {
      await press('e');
      return sel;
    }
  }
  throw new Error(`Ziel ${selId} nicht erreichbar`);
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: VW, height: VH }, acceptDownloads: true });
// Offline-Prüfung: jede Anfrage an fremde Hosts wird blockiert und als Fehler protokolliert
const host = new URL(url).host;
await context.route('**/*', (route) => {
  const u = new URL(route.request().url());
  if (u.host !== host && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) {
    errors.push(`Netzwerkzugriff nach außen: ${u.href}`);
    return route.abort();
  }
  return route.continue();
});
page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

async function loadPage() {
  await page.goto(url, { waitUntil: 'load' });
  await waitFor(() => window.__game && window.__game.debug.mode() === 'menu', undefined, 240000);
  await page.evaluate(() => {
    window.__ui_blocking = () => {
      const s = window.__game;
      return s && s['ui'] ? s['ui'].isBlockingInput() : false;
    };
  });
  await frames(2);
}

const CLASS_NAMES = { fighter: 'Kämpfer', wizard: 'Magier', rogue: 'Schurke', cleric: 'Kleriker', ranger: 'Waldläufer', bard: 'Barde' };
async function creatorTab(label) {
  const t = page.locator('.cr__tabs button', { hasText: label }).first();
  if (await t.count()) {
    await t.click();
    await frames(2);
    return true;
  }
  return false;
}
async function newGameViaCreator(race, name, extra, cls = 'fighter') {
  await page.locator('button', { hasText: 'Neues Spiel' }).first().click();
  await waitFor(() => window.__game.debug.mode() === 'creator', undefined, 30000);
  await page.locator('.cr__race', { hasText: RACE_NAMES[race] }).first().click();
  await frames(2);
  if (extra) await extra();
  // Klasse wählen (Heldensystem)
  assert(await creatorTab('Klasse'), 'Reiter „Klasse“ fehlt');
  await page.locator('.hero-class', { hasText: CLASS_NAMES[cls] }).first().click();
  await frames(2);
  // Hintergrund: Vorschlag übernehmen, aber Reiter einmal öffnen
  assert(await creatorTab('Hintergrund'), 'Reiter „Hintergrund“ fehlt');
  assert((await page.locator('.hero-bg.is-active').count()) === 1, 'kein Hintergrund gewählt');
  // Menschen: Bonustalent
  if (race === 'human') {
    assert(await creatorTab('Talent'), 'Reiter „Talent“ fehlt');
    await page.locator('.hero-tpick__opt:not([disabled])').first().click();
    await frames(2);
  }
  const input = page.locator('.cr__name').first();
  if (!(await input.isVisible())) await page.locator('.cr__tabs button').first().click();
  await page.locator('.cr__name').first().fill(name);
  await page.locator('.cr__tabs button').last().click(); await page.locator('.cr__start').first().click();
  await waitFor(() => window.__game.debug.mode() === 'playing' && !!window.__game.debug.state(), undefined, 60000);
  await frames(4);
}

async function quitToMenuViaPause() {
  await press('Escape');
  await page.locator('button', { hasText: 'Zum Hauptmenü' }).first().click();
  await frames(1);
  const confirmBtn = page.locator('.ui-win--confirm button', { hasText: 'Zum Hauptmenü' }).first();
  await confirmBtn.click();
  await waitFor(() => window.__game.debug.mode() === 'menu', undefined, 30000);
}

try {
  await check('Laden & Hauptmenü ohne Fehler', async () => {
    await loadPage();
    await shot('01_menu');
    assert(errors.length === 0, errors.join('\n'));
  });

  // ── 1. Charaktererstellung & Spielstart mit jeder Rasse ──
  for (const race of RACES) {
    await check(`Charaktererstellung & Start: ${RACE_NAMES[race]}`, async () => {
      const before = errors.length;
      const cls = Object.keys(CLASS_NAMES)[ALL_RACES.indexOf(race) % 6];
      await newGameViaCreator(race, `Test${race}`, undefined, cls);
      const s = await S();
      assert(s.character.appearance.race === race, `Rasse ${s.character.appearance.race}`);
      assert(s.character.hero && s.character.hero.classId === cls, `Klasse ${s.character.hero?.classId} statt ${cls}`);
      assert(s.player.hp > 0 && s.player.hp === (await g(() => window.__game.getStats().maxHp)), 'Leben nicht voll');
      assert(s.character.name === `Test${race}`, 'Name falsch');
      const p = await g(() => window.__game.debug.player());
      assert(p.area === 'eichenfurt.exterior', 'falscher Startbereich');
      await page.keyboard.down('KeyW');
      // Taste halten, bis die Figur ein Stück weit ist; mit Software-Rendering vergeht im Spiel weniger Zeit als auf der Uhr
      const moved = await page.waitForFunction(([x, z]) => { const q = window.__game.debug.player(); return Math.hypot(q.x - x, q.z - z) > 0.4; }, [p.x, p.z], { timeout: 15000, polling: 100 }).then(() => true, () => false);
      await page.keyboard.up('KeyW');
      assert(moved, 'Figur bewegt sich nicht');
      await shot(`02_race_${race}`);
      assert(errors.length === before, errors.slice(before).join('\n'));
      await quitToMenuViaPause();
    });
  }

  // Rassenoption im Generator wirkt und wird gespeichert
  await check('Generator: rassenspezifische Option (Tiefling-Hörner) wird übernommen', async () => {
    await newGameViaCreator('tiefling', 'Hornträger', async () => {
      const tab = page.locator('.cr__tabs button', { hasText: 'Aussehen' }).first();
      if (await tab.count()) await tab.click();
      await page.locator('button', { hasText: 'Gerade' }).first().click();
      await frames(2);
    });
    const s = await S();
    assert(s.character.appearance.raceOptions.hornStyle === 'straight', `hornStyle=${s.character.appearance.raceOptions.hornStyle}`);
    await quitToMenuViaPause();
  });

  // ── 2. Hauptdurchlauf ──
  await check('Neues Spiel (Mensch) für den Hauptdurchlauf', async () => {
    await newGameViaCreator('human', 'Alrik', undefined, 'fighter');
    await g(() => window.__game.updateSettings({ textSpeed: 'instant' }));
    const s = await S();
    assert(s.inventory.gold >= 60, `Startgold ${s.inventory.gold}`);
    assert(s.character.hero.bonusTalent, 'Bonustalent fehlt');
    const sheet = await g(() => window.__game.heroSheet());
    assert(sheet.talents.length >= 4 && sheet.abilities.some((a) => a.unlocked), 'Heldenbogen unvollständig');
  });

  await check('Bewegung, Laufen und Kollision mit Gebäude', async () => {
    await setTime(10 * 60);
    await teleport('eichenfurt.exterior', -9, -11, Math.PI); // vor der Taverne, Blick nach Norden
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await frames(40);
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    const p = await g(() => window.__game.debug.player());
    assert(p.z > -17.05, `Figur ist in die Taverne eingedrungen (z=${p.z.toFixed(2)})`);
    assert(p.z < -12.5, `Figur hat sich kaum bewegt (z=${p.z.toFixed(2)})`);
    // Laufen auf freiem Feld verbraucht Ausdauer
    await teleport('eichenfurt.exterior', -30, 45, 0);
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    let minSt = 100;
    for (let i = 0; i < 6; i++) {
      await frames(1);
      minSt = Math.min(minSt, (await S()).player.stamina);
    }
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    assert(minSt < 100, 'Laufen verbraucht keine Ausdauer');
  });

  await check('Springen', async () => {
    await teleport('eichenfurt.exterior', 0, 20, 0);
    const y0 = (await g(() => window.__game.debug.player())).y;
    await g((y0) => {
      window.__maxY = y0;
      const tick = () => {
        const p = window.__game.debug.player();
        if (p) window.__maxY = Math.max(window.__maxY, p.y);
        if (window.__maxYActive) requestAnimationFrame(tick);
      };
      window.__maxYActive = true;
      requestAnimationFrame(tick);
    }, y0);
    await page.keyboard.press('Space');
    await frames(8);
    const maxY = await g(() => { window.__maxYActive = false; return window.__maxY; });
    assert(maxY > y0 + 0.2, `kein Sprung (y0=${y0.toFixed(2)}, max=${maxY.toFixed(2)})`);
  });

  await check('Fluss nur über die Brücke passierbar; Brückendeck begehbar', async () => {
    await teleport('eichenfurt.exterior', 46, 6, Math.PI / 2);
    const p = await g(() => window.__game.debug.player());
    assert(p.y > 1.5, `Brückenhöhe zu niedrig (${p.y.toFixed(2)})`);
    await teleport('eichenfurt.exterior', 37, 30, Math.PI / 2); // Westufer, Blick nach Osten in den Fluss
    await page.keyboard.down('KeyW');
    await frames(30);
    await page.keyboard.up('KeyW');
    const q = await g(() => window.__game.debug.player());
    assert(q.x < 41.5, `Figur ist in den tiefen Fluss gelaufen (x=${q.x.toFixed(2)})`);
  });

  await check('Tür öffnen: Taverne betreten und verlassen', async () => {
    await useObject('door:portal.tavern:a', 'eichenfurt.exterior', -9, -16.85, 1.4);
    await waitFor(() => window.__game.debug.player().area === 'eichenfurt.tavern', undefined, 30000);
    await frames(4);
    await shot('03_tavern');
    await useObject('door:portal.tavern:b', 'eichenfurt.tavern', 0, 5.85, 1.3);
    await waitFor(() => window.__game.debug.player().area === 'eichenfurt.exterior', undefined, 30000);
  });

  await check('Schild lesen & Kontexthinweis', async () => {
    await useObject('read:read.notice_board', 'eichenfurt.exterior', -11, -5.2, 1.6);
    await frames(2);
    const txt = await page.evaluate(() => document.body.innerText);
    assert(txt.includes('BEKANNTMACHUNG'), 'Aushang wird nicht angezeigt');
    await press('Escape');
    assert((await flag('rumor.ruin_lights')) === true, 'Lesen setzt kein Flag');
  });

  await check('Dialog per Tastatur und Questbeginn (Met für den Goldenen Krug)', async () => {
    await setTime(10 * 60);
    assert((await S()).quests.q_arrival?.status === 'active', 'Einstiegsauftrag „Ankunft“ nicht aktiv');
    await talk('berthold');
    // erstes Gespräch mit Berthold schließt den Einstieg ab
    assert((await S()).quests.q_arrival?.status === 'completed', 'Einstiegsauftrag nicht abgeschlossen');
    await shot('04_dialog');
    const d = await g(() => window.__game.debug.dialog());
    const idx = d.options.findIndex((o) => o.text.includes('Wie laufen die Geschäfte'));
    assert(idx >= 0 && idx < 9, 'Option fehlt');
    await page.keyboard.press(String(idx + 1)); // Zifferntaste wählt die Option
    await frames(3);
    await choose('Ich sehe auf dem Hof nach');
    await endDialog();
    assert((await stage('q_mead')) === 'active:ask_ida', await stage('q_mead'));
  });

  await check('Handel: Kauf, Verkauf und Fehlerfälle', async () => {
    await talk('berthold');
    await choose('Küche und Keller');
    await waitFor(() => !window.__game.debug.dialog(), undefined, 20000);
    await frames(2);
    await shot('05_trade');
    const g0 = await gold();
    let r = await g(() => window.__game.buy('merchant.tavern', 'stew', 1));
    assert(r.ok, `Kauf fehlgeschlagen: ${r.reason}`);
    assert((await gold()) < g0, 'Gold nicht abgezogen');
    assert((await count('stew')) >= 1, 'Eintopf nicht im Inventar');
    r = await g(() => window.__game.buy('merchant.tavern', 'ale', 500));
    assert(!r.ok, 'Kauf von 500 Bier hätte scheitern müssen');
    r = await g(() => window.__game.buy('merchant.tavern', 'stew', 0));
    assert(!r.ok, 'Menge 0 hätte scheitern müssen');
    const g1 = await gold();
    r = await g(() => window.__game.sell('merchant.tavern', 'bread', 1));
    assert(r.ok, `Verkauf fehlgeschlagen: ${r.reason}`);
    assert((await gold()) >= g1, 'Verkauf brachte kein Gold');
    r = await g(() => window.__game.sell('merchant.tavern', 'potion_heal_small', 1));
    assert(!r.ok, 'Wirt hätte keinen Heiltrank ankaufen dürfen');
    const stock = await g(() => window.__game.debug.state().merchants['merchant.tavern'].stock.bread);
    assert(stock >= 1, 'Händlerbestand nicht aktualisiert');
    await endDialog();
  });

  await check('Dienstleistung Übernachten (Zeit, Gold, Erholung)', async () => {
    await setTime(21 * 60);
    const g0 = await gold();
    const day0 = (await S()).world.day;
    await talk('berthold');
    await choose('Zimmer');
    const d = await g(() => window.__game.debug.dialog());
    const opt = d.options.find((o) => o.enabled && /Gold/.test(o.text));
    assert(opt, 'keine Zimmeroption mit Preis');
    await choose(opt.text);
    await waitFor(() => !window.__game.debug.dialog(), undefined, 20000);
    await waitFor((d0) => { const s = window.__game.debug.state(); return s.world.day > d0 && s.world.minute < 8 * 60; }, day0, 60000);
    const s = await S();
    assert(s.inventory.gold === g0 - 10, `Gold ${g0} → ${s.inventory.gold}`);
    assert(s.player.hp >= (await g(() => window.__game.getStats().maxHp)), `Leben nach Schlaf ${s.player.hp}`);
    await frames(6);
  });

  await check('Quest 1 vollständig: Ida → Thorgrim → Ida → Berthold', async () => {
    await setTime(9 * 60);
    await say('ida', 'Berthold schickt mich', 'Ich besorge dir einen neuen Beschlag');
    assert((await stage('q_mead')) === 'active:get_fitting', await stage('q_mead'));
    await say('thorgrim', 'Radbeschlag', 'zwanzig Gold');
    assert((await stage('q_mead')) === 'active:bring_fitting', await stage('q_mead'));
    await say('ida', 'neuer Radbeschlag');
    assert((await stage('q_mead')) === 'active:deliver_barrel', await stage('q_mead'));
    const g0 = await gold();
    await say('berthold', 'Fass Honigmet');
    const s = await S();
    assert(s.quests.q_mead.status === 'completed' && s.quests.q_mead.ending === 'delivered', JSON.stringify(s.quests.q_mead));
    assert(s.inventory.gold === g0 + 35, 'Belohnung falsch');
    assert(s.world.flags['tavern.regular'] === true, 'Konsequenz (Stammgast) fehlt');
  });

  await check('Quest 2 vollständig: Mondkraut sammeln (echte Interaktion) und abgeben', async () => {
    await setTime(9 * 60);
    await say('mirella', ['Kann ich dir irgendwie helfen', 'Aushang wegen des Mondkrauts'], 'Ich bringe dir fünf Pflanzen');
    assert((await stage('q_moonwort')) === 'active:collect', await stage('q_moonwort'));
    const spots = [['pk.moonwort.1', 99, -69], ['pk.moonwort.2', 111, -81], ['pk.moonwort.3', 97, -83], ['pk.moonwort.4', 113, -67], ['pk.moonwort.5', 104, -88]];
    for (const [id, x, z] of spots) await pickup(id, x, z);
    assert((await count('herb_moonwort')) === 5, `Mondkraut: ${await count('herb_moonwort')}`);
    assert((await stage('q_moonwort')) === 'active:return', await stage('q_moonwort'));
    const r = await g(() => window.__game.dropItem('herb_moonwort', 1));
    assert(!r.ok, 'Questgegenstand hätte nicht abgelegt werden dürfen');
    await setTime(10 * 60);
    await say('mirella', 'Hier ist dein Mondkraut', 'Gold und Heiltränke');
    const s = await S();
    assert(s.quests.q_moonwort.status === 'completed', JSON.stringify(s.quests.q_moonwort));
    assert((await count('potion_heal')) >= 2, 'Belohnung (Heiltränke) fehlt');
  });

  await check('Quest 3 vollständig: Ruine, Inschrift, Runenrätsel, Gruft, Entscheidung, Bericht', async () => {
    await setTime(9 * 60);
    await say('aldric', ['Was beschäftigt den Vorsteher', 'Aushang über die Lichter'], 'Ich sehe mir die Warte an');
    assert((await stage('q_ruin')) === 'active:investigate', await stage('q_ruin'));
    await teleport('eichenfurt.exterior', 126.5, -126, Math.PI);
    await waitFor(() => window.__game.debug.flag('loc.ruin') === true, undefined, 30000);
    await useObject('read:read.ruin_tablet', 'eichenfurt.exterior', 123, -130.5, 1.4);
    await frames(2);
    await press('Escape');
    assert((await stage('q_ruin')) === 'active:open_seal', await stage('q_ruin'));
    // falsche Reihenfolge → Rückschlag
    const hp0 = (await S()).player.hp;
    await useObject('special:rune.oak', 'eichenfurt.exterior', 128, -136, 1.5);
    assert((await S()).player.hp < hp0, 'Falsche Rune ohne Wirkung');
    for (const [id, x, z] of [['rune.moon', 123, -145], ['rune.river', 133, -145], ['rune.oak', 128, -136]]) {
      await useObject(`special:${id}`, 'eichenfurt.exterior', x, z, 1.5);
    }
    assert((await flag('ruin.seal_open')) === true, 'Siegel nicht geöffnet');
    await shot('06_seal_open');
    await useObject('door:portal.crypt:a', 'eichenfurt.exterior', 128, -141, 1.6);
    await waitFor(() => window.__game.debug.player().area === 'eichenfurt.crypt', undefined, 30000);
    await frames(4);
    await shot('07_crypt');
    await useObject('chest:chest.crypt_sarcophagus', 'eichenfurt.crypt', 0, -2.8, 1.6);
    await frames(2);
    const r = await g(() => window.__game.takeAllFromContainer('chest.crypt_sarcophagus'));
    assert(r.ok, r.reason);
    await press('Escape');
    assert((await count('amulet_star')) === 1, 'Amulett fehlt');
    assert((await S()).player.cursed === true, 'Fluch fehlt');
    assert((await stage('q_ruin')) === 'active:decide', await stage('q_ruin'));
    await useObject('door:portal.crypt:b', 'eichenfurt.crypt', 0, 4.6, 1.2);
    await waitFor(() => window.__game.debug.player().area === 'eichenfurt.exterior', undefined, 30000);
    await setTime(10 * 60);
    await say('elinor', 'Sternenamulett', 'in den Tempel');
    let s = await S();
    assert(s.player.cursed === false && s.world.flags['amulet.temple'] === true && s.world.flags['blessing.elinor'] === true, 'Entscheidung ohne Konsequenzen');
    await say('aldric', 'Tempel');
    s = await S();
    assert(s.quests.q_ruin.status === 'completed' && s.quests.q_ruin.ending === 'temple', JSON.stringify(s.quests.q_ruin));
  });

  await check('Quest 4 vollständig: Brief für die Brückenwache', async () => {
    await setTime(10 * 60);
    await say('aldric', 'sonst irgendwie helfen', 'Gib her');
    assert((await count('letter_elder')) === 1, 'Brief fehlt');
    await say('rhogar', 'Brief von Aldric');
    const s = await S();
    assert(s.quests.q_letter.status === 'completed', JSON.stringify(s.quests.q_letter));
    const again = await g(() => { const s = window.__game.debug.state(); return s.quests.q_letter.rewardGranted; });
    assert(again === true, 'Belohnungsstatus fehlt');
  });

  await check('Heilung beim Tempel (nach Segen kostenlos)', async () => {
    await g(() => { window.__game.debug.state().player.hp = 5; });
    const g0 = await gold();
    await setTime(10 * 60);
    await say('elinor', 'Wunden heilen');
    const s = await S();
    assert(s.player.hp >= (await g(() => window.__game.getStats().maxHp)), `Leben ${s.player.hp}`);
    assert(s.inventory.gold === g0, 'Heilung hätte kostenlos sein müssen');
  });

  await check('Inventar: Panel, Benutzen, Ausrüsten, Ablegen und Aufheben', async () => {
    await teleport('eichenfurt.exterior', 0, 22, 0);
    await press('i');
    await shot('08_inventory');
    assert(await g(() => window.__ui_blocking()), 'Inventar blockiert die Eingabe nicht');
    await press('Escape');
    assert(!(await g(() => window.__ui_blocking())), 'Steuerung nach Schließen nicht freigegeben');
    await g(() => { window.__game.debug.state().player.hp = 5; });
    let r = await g(() => window.__game.useItem('potion_heal'));
    assert(r.ok, r.reason);
    assert((await S()).player.hp > 5, 'Trank wirkungslos');
    r = await g(() => window.__game.unequip('cloak'));
    assert(r.ok, r.reason);
    assert(!(await S()).inventory.equipment.cloak, 'Umhang noch ausgerüstet');
    r = await g(() => window.__game.equip('cloak_travel'));
    assert(r.ok, r.reason);
    const before = await count('apple') + (await count('bread'));
    const item = (await count('bread')) > 0 ? 'bread' : 'stew';
    const n0 = await count(item);
    r = await g((i) => window.__game.dropItem(i, 1), item);
    assert(r.ok, r.reason);
    assert((await count(item)) === n0 - 1, 'Ablegen fehlgeschlagen');
    await frames(3);
    const sel = await g(() => window.__game.debug.selection());
    assert(sel && sel.id.startsWith('dropped:'), `abgelegter Gegenstand nicht anwählbar: ${JSON.stringify(sel)}`);
    await press('e');
    assert((await count(item)) === n0, 'Aufheben fehlgeschlagen');
    void before;
  });

  // ── 3. Heldensystem: Talente, Fähigkeiten, Kreaturen, Stollen ──
  await check('Dialog: Talent-Optionen mit Etikett, fehlendes Talent gesperrt mit Grund', async () => {
    await setTime(10 * 60);
    await talk('oswin');
    let found = null;
    for (let depth = 0; depth < 3 && !found; depth++) {
      const d = await g(() => window.__game.debug.dialog());
      assert(d, 'Gespräch mit Oswin nicht offen');
      found = d.options.find((o) => o.tag);
      if (found) break;
      // nur Gesprächszweige – keine Option, die das Handelsfenster öffnet
      const next = d.options.find((o) => o.enabled && o.icon !== 'trade' && /Preise reden|Rabatt|handeln/i.test(o.text));
      if (!next) break;
      await choose(next.text);
    }
    assert(found, 'keine Option mit Talent-Etikett bei Oswin gefunden');
    assert(found.tag.label && found.tag.kind, 'Etikett unvollständig');
    if (!found.enabled) assert(found.reason && /Benötigt/.test(found.reason), `Grund fehlt: ${JSON.stringify(found)}`);
    assert((await page.locator('.dlg__tag').count()) > 0, 'Etikett wird im Dialogfenster nicht angezeigt');
    await shot('10_dialog_tags');
    await endDialog();
  });

  await check('Schleichen (X) und Fähigkeitenleiste', async () => {
    await teleport('eichenfurt.exterior', 0, 22, 0);
    await press('x');
    assert(await g(() => window.__game['sneaking'] === true), 'Schleichen nicht aktiv');
    await press('x');
    assert(await g(() => window.__game['sneaking'] === false), 'Schleichen nicht beendet');
    const slots = await g(() => window.__game['abilities'].slots());
    assert(slots.some((x) => x.key === '1' && x.kind === 'ability'), `Fähigkeit auf Taste 1 fehlt: ${JSON.stringify(slots)}`);
    // Leiste: nur, was sich benutzen lässt – spätere Fähigkeiten stehen im Fenster „Held“
    const learned = slots.filter((x) => x.kind === 'ability').length;
    assert((await page.locator('.abar__slot--ability').count()) === learned, 'Fähigkeitenleiste fehlt im HUD');
    assert((await page.locator('.abar__slot.is-locked, .abar__slot.is-empty').count()) === 0, 'leere oder gesperrte Plätze in der Leiste');
    await page.keyboard.press('c');
    await page.locator('.ui-win--character .csh__abil').first().waitFor({ timeout: 5000 });
    assert((await page.locator('.ui-win--character .csh__abil').count()) >= 3, 'Fähigkeiten fehlen im Fenster „Held“');
    assert((await page.locator('.ui-win--character .csh__abil.is-locked').count()) >= 1, 'spätere Fähigkeiten fehlen im Fenster „Held“');
    await page.keyboard.press('Escape');
    await frames(3);
  });

  await check('Quest Wölfe: bemerkt werden, Rudel am Bau mit Kampfschrei vertreiben, Bericht', async () => {
    await setTime(9 * 60);
    await say('ida', ['Wie steht es um deinen Hof', 'Kopfgeld für deine Wölfe'], 'Ich kümmere mich um die Wölfe');
    assert((await stage('q_wolves')).startsWith('active:'), await stage('q_wolves'));
    const c = await g(() => window.__game['world'].region.encounters.find((e) => e.id === 'enc.wolves_den').center);
    let pos = null;
    for (let k = 0; k < 16 && !pos; k++) {
      const a = (k * Math.PI) / 8;
      const x = c[0] + Math.sin(a) * 7, z = c[1] + Math.cos(a) * 7;
      const free = await g(([x, z]) => { const w = window.__game['world']; return !w.active.collision.circleOverlaps(x, z, 0.5) && w.hf.waterDepthAt(x, z) < 0.3; }, [x, z]);
      if (free) pos = [x, z];
    }
    assert(pos, 'kein freier Platz am Bau');
    await teleport('eichenfurt.exterior', pos[0], pos[1], 0);
    await g(([x, z]) => window.__game.debug.faceTowards(x, z), c);
    // Der Ort wird zweimal je Sekunde geprüft; ohne Warten kann das Rudel schon vertrieben sein, bevor der Bau entdeckt ist
    await waitFor(() => window.__game.debug.state().quests.q_wolves?.stage === 'deal', undefined, 30000);
    await waitFor(() => window.__game['creatures'].nearbyThreat().noticed, undefined, 60000);
    await shot('11_wolves_noticed');
    const r = await g(() => window.__game.useAbility('battle_cry'));
    assert(r.ok, r.reason);
    await waitFor(() => !!window.__game.debug.state().world.encounters['enc.wolves_den']?.done, undefined, 60000);
    assert((await flag('wolves.driven_off')) === true, 'Flag wolves.driven_off fehlt');
    await shot('12_wolves_driven');
    await setTime(10 * 60);
    await say('ida', 'Die Wölfe sind fort');
    const s = await S();
    assert(s.quests.q_wolves.status === 'completed' && s.quests.q_wolves.ending === 'driven', JSON.stringify(s.quests.q_wolves));
  });

  await check('Stufenaufstieg über das Fenster (Taste L)', async () => {
    await ensureFree();
    await teleport('eichenfurt.exterior', 0, 22, 0);
    const lvl0 = (await S()).character.hero.level;
    assert(await g(() => window.__game.levelUpPreview() !== null), `kein Aufstieg bereit (EP ${(await S()).character.hero.xp})`);
    await press('l');
    assert(await g(() => window.__ui_blocking()), 'Aufstiegsfenster nicht offen');
    await shot('13_levelup');
    await press('1');
    await press('Enter');
    await frames(4);
    const lvl1 = (await S()).character.hero.level;
    assert(lvl1 === lvl0 + 1, `Stufe ${lvl0} → ${lvl1}`);
    await ensureFree();
  });

  await check('Silberstollen: Tor mit Kraft aufbrechen, Felsbrocken, Unterhandlung mit Krummzahn', async () => {
    await setTime(11 * 60);
    const st0 = await S();
    if (st0.character.hero.statUps.kraft === undefined && (await g(() => window.__game.heroSheet().stats.find((x) => x.id === 'kraft').value)) < 4) {
      throw new Error('Testfigur hat zu wenig Kraft für das Tor');
    }
    const portal = await g(() => window.__game['world'].region.portals.find((p) => p.id === 'portal.mine'));
    await useObject('door:portal.mine:a', 'eichenfurt.exterior', portal.a.pos[0], portal.a.pos[1], 1.6);
    await frames(4);
    // ggf. Auswahl der Wege bestätigen
    const confirmBtn = page.locator('.ui-win--confirm button', { hasText: 'Kraft' }).first();
    if (await confirmBtn.count()) await confirmBtn.click();
    await waitFor(() => window.__game.debug.player().area === 'eichenfurt.mine', undefined, 60000);
    assert((await S()).world.unlocked.includes('portal.mine'), 'Tor nicht als geöffnet vermerkt');
    await frames(6);
    await shot('14_mine');
    // Felsbrocken (Kraft 4)
    const boulder = await g(() => window.__game['world'].region.specials.find((x) => x.id === 'chk.mine_boulder'));
    assert(boulder, 'Felsbrocken fehlt');
    await useObject('special:chk.mine_boulder', 'eichenfurt.mine', boulder.pos[0], boulder.pos[1], 1.6);
    await frames(4);
    const cb = page.locator('.ui-win--confirm button', { hasText: 'Kraft' }).first();
    if (await cb.count()) await cb.click();
    await waitFor(() => window.__game.debug.flag('mine.boulder_moved') === true, undefined, 30000);
    // Krummzahn: Unterhandlung beim Annähern
    await g(() => { window.__game.debug.state().inventory.gold += 100; });
    const boss = await g(() => window.__game['world'].region.encounters.find((e) => e.id === 'enc.mine_boss'));
    const traps = await g(() => window.__game['world'].region.traps.filter((t) => t.area === 'eichenfurt.mine').map((t) => [t.pos[0], t.pos[1], t.radius]));
    let pos = null;
    for (const d of [7, 8, 9, 6, 10]) {
      for (let k = 0; k < 16 && !pos; k++) {
        const a = (k * Math.PI) / 8;
        const x = boss.center[0] + Math.sin(a) * d, z = boss.center[1] + Math.cos(a) * d;
        if (traps.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r + 1.5)) continue;
        const free = await g(([x, z]) => { const a = window.__game['world'].active; return !a.collision.circleOverlaps(x, z, 0.5) && (!a.dungeon || a.dungeon.walkableAt?.(x, z) !== false); }, [x, z]);
        if (free) pos = [x, z];
      }
      if (pos) break;
    }
    assert(pos, 'kein freier Platz vor der Halle');
    await teleport('eichenfurt.mine', pos[0], pos[1], 0);
    await g(([x, z]) => window.__game.debug.faceTowards(x, z), boss.center);
    await waitFor(() => !!window.__game.debug.dialog(), undefined, 60000);
    await shot('15_parley');
    const d = await g(() => window.__game.debug.dialog());
    assert(d.npc === 'krummzahn', `Unterhandlung mit ${d.npc}`);
    for (let i = 0; i < 4; i++) {
      const dd = await g(() => window.__game.debug.dialog());
      if (!dd) break;
      const o = dd.options.find((x) => x.enabled && /Sechzig Gold/.test(x.text)) ?? dd.options.find((x) => x.enabled && /Gold|abziehen|Abziehen/.test(x.text) && !/zurückweichen/.test(x.text));
      if (!o) break;
      await choose(o.text);
      if (await flag('goblins.parley_paid')) break;
    }
    await endDialog();
    assert((await flag('goblins.parley_paid')) === true, 'Krummzahn nicht friedlich gelöst');
    const s = await S();
    assert(s.world.encounters['enc.mine_boss']?.done, 'Gruppe Krummzahn nicht gelöst');
    assert((await count('cage_key')) === 1, 'Käfigschlüssel fehlt');
    // zurück ins Freie
    const sp = await g((id) => window.__game['world'].region.spawns.find((x) => x.id === id), portal.a.spawn);
    await teleport('eichenfurt.exterior', sp.pos[0], sp.pos[1], sp.yaw);
  });

  await check('Treppen, Stufen und Podeste in allen Bereichen begehbar (hinauf und hinunter)', async () => {
    const fails = [];
    const areas = await g(() => window.__game['world'].region.areas.filter((a) => !a.interior?.dungeon).map((a) => a.id));
    let groupsChecked = 0;
    for (const area of areas) {
      const sp = await g((a) => window.__game['world'].region.spawns.find((s) => s.area === a), area);
      if (!sp) continue;
      await teleport(area, sp.pos[0], sp.pos[1], sp.yaw);
      const boxes = await g(() => window.__game.debug.walkSurfaces());
      const groups = new Map();
      for (const b of boxes) {
        if (!b.group || b.handle) continue;
        if (!groups.has(b.group)) groups.set(b.group, []);
        groups.get(b.group).push(b);
      }
      for (const [name, bxs] of groups) {
        groupsChecked++;
        const lo = bxs.reduce((a, c) => (c.top < a.top ? c : a));
        const hi = bxs.reduce((a, c) => (c.top > a.top ? c : a));
        const shaft = bxs.some((b) => b.below);
        let dx = hi.x - lo.x, dz = hi.z - lo.z;
        const L = Math.hypot(dx, dz) || 1;
        dx /= L; dz /= L;
        if (shaft) {
          // Schacht nach unten: vom oberen Rand hineingehen → Übergang
          await g(([a, x, z]) => window.__game.debug.teleport(a, x, z, 0), [area, hi.x + dx * 1.2, hi.z + dz * 1.2]);
          const r = await g(([x, z]) => window.__game.debug.walkTo(x, z), [lo.x, lo.z]);
          if (!r.trigger) fails.push(`${name}: Schacht ohne Übergang`);
          continue;
        }
        const sx = lo.x - dx * 1.3, sz = lo.z - dz * 1.3;
        await g(([a, x, z]) => window.__game.debug.teleport(a, x, z, 0), [area, sx, sz]);
        const up = await g(([x, z]) => window.__game.debug.walkTo(x, z), [hi.x, hi.z]);
        if (up.trigger) continue; // Treppe ins Obergeschoss/hinaus: Übergang ausgelöst
        if (up.dist > 0.5) fails.push(`${name}: oben nicht erreicht (Rest ${up.dist.toFixed(2)} m)`);
        else if (Math.abs(up.y - hi.top) > 0.08) fails.push(`${name}: Fußhöhe oben ${up.y.toFixed(2)} statt ${hi.top.toFixed(2)}`);
        const down = await g(([x, z]) => window.__game.debug.walkTo(x, z), [sx, sz]);
        if (down.dist > 0.5) fails.push(`${name}: zurück nicht erreicht (Rest ${down.dist.toFixed(2)} m)`);
        else if (Math.abs(down.y - down.ground) > 0.05) fails.push(`${name}: Füße unten nicht am Boden`);
      }
      // Innenraum: durch die geschlossene Tür kann man nicht hinauslaufen
      const def = await g((a) => window.__game['world'].region.areas.find((x) => x.id === a).interior, area);
      if (def && def.entrance !== 'none' && def.walls !== 'cave') {
        await g(([a, z]) => window.__game.debug.teleport(a, 0, z, 0), [area, def.size[1] / 2 - 1.2]);
        const r = await g((z) => window.__game.debug.walkTo(0, z), def.size[1] / 2 + 2);
        if (r.z >= def.size[1] / 2) fails.push(`${area}: durch die Tür hinausgelaufen`);
      }
    }
    assert(groupsChecked >= 20, `nur ${groupsChecked} Stufengruppen gefunden`);
    assert(fails.length === 0, fails.join('\n'));
  });

  await check('Treppe ins Obergeschoss: Hinaufgehen wechselt den Raum, Hinabgehen zurück (echte Steuerung)', async () => {
    // Der letzte Prüfgang endet auf einer Treppe: erst weg von dort, sonst löst sie nach der Sperrzeit einen Raumwechsel
    // aus, der das Versetzen unten überschreibt
    const sp = await g((id) => window.__game['world'].region.spawns.find((s) => s.id === id), 'spawn.tavern.in');
    await teleport(sp.area, sp.pos[0], sp.pos[1], sp.yaw);
    await g(() => new Promise((r) => setTimeout(r, 2100))); // Sperrzeit der Prüfgänge abwarten
    const pt = await g(() => window.__game['world'].region.portals.find((p) => p.id === 'portal.tavern_stairs'));
    await teleport('eichenfurt.tavern', pt.a.pos[0], pt.a.pos[1], pt.a.yaw);
    await g((yaw) => window.__game['cam'].snapBehind(yaw), pt.walk.a.rot);
    await page.keyboard.down('w');
    try {
      await waitFor(() => window.__game.debug.player().area === 'eichenfurt.tavern_upper', undefined, 60000);
    } finally {
      await page.keyboard.up('w');
    }
    await frames(6);
    await shot('16_upstairs');
    const st = await g(() => window.__game.debug.player());
    assert(st.y > -0.05 && st.y < 0.1, `Füße oben nicht auf dem Boden (${st.y})`);
    // zurück: in den Schacht gehen
    await g((yaw) => window.__game['cam'].snapBehind(yaw), pt.walk.b.rot + Math.PI);
    await page.keyboard.down('w');
    try {
      await waitFor(() => window.__game.debug.player().area === 'eichenfurt.tavern', undefined, 60000);
    } finally {
      await page.keyboard.up('w');
    }
  });

  await check('Panels Tagebuch, Karte, Charakter öffnen/schließen', async () => {
    for (const k of ['j', 'm', 'c']) {
      await press(k);
      assert(await g(() => window.__ui_blocking()), `Panel ${k} nicht offen`);
      await shot(`09_panel_${k}`);
      await press('Escape');
      assert(!(await g(() => window.__ui_blocking())), `Panel ${k} nicht geschlossen`);
    }
  });

  let snapshot;
  await check('Speichern in Slot 1', async () => {
    await teleport('eichenfurt.exterior', 5, 18, 1);
    const r = await g(() => window.__game.saveTo('slot1'));
    assert(r.ok, r.reason);
    snapshot = await g(() => JSON.parse(JSON.stringify(window.__game.debug.state())));
  });

  await check('Seite neu laden und Slot 1 über das Menü laden: Zustand identisch', async () => {
    await loadPage();
    await page.locator('button', { hasText: 'Laden' }).first().click();
    await frames(2);
    await shot('10_saves');
    const r = await g(() => window.__game.loadFrom('slot1'));
    assert(r.ok, r.reason);
    await waitFor(() => window.__game.debug.mode() === 'playing', undefined, 30000);
    const s = await g(() => JSON.parse(JSON.stringify(window.__game.debug.state())));
    const keys = ['inventory', 'quests', 'merchants', 'character', 'dialog'];
    for (const k of keys) assert(JSON.stringify(s[k]) === JSON.stringify(snapshot[k]), `Abweichung in ${k}`);
    {
      const fa = s.world.flags, fb = snapshot.world.flags;
      const diff = [...new Set([...Object.keys(fa), ...Object.keys(fb)])].filter((k) => fa[k] !== fb[k]);
      assert(diff.length === 0, `Flags weichen ab: ${diff.join(', ')}`);
      assert(JSON.stringify(fa) === JSON.stringify(fb), 'Flags in anderer Reihenfolge');
    }
    assert(JSON.stringify(s.world.pickupsTaken) === JSON.stringify(snapshot.world.pickupsTaken), 'Aufgesammeltes weicht ab');
    assert(JSON.stringify(s.world.chests) === JSON.stringify(snapshot.world.chests), 'Truhen weichen ab');
    assert(Math.abs(s.world.minute - snapshot.world.minute) < 3 && s.world.day === snapshot.world.day, 'Zeit weicht ab');
    assert(Math.hypot(s.player.x - snapshot.player.x, s.player.z - snapshot.player.z) < 0.6, 'Position weicht ab');
    assert(await g(() => window.__game.debug.flag('amulet.temple')), 'Weltzustand fehlt');
  });

  await check('Export/Import und beschädigter Spielstand', async () => {
    const ex = await g(() => window.__game.exportSave());
    assert(ex && ex.content.includes('eichenfurt-save'), 'Export fehlgeschlagen');
    let r = await g((t) => window.__game.importSave(t), ex.content);
    assert(r.ok, r.reason);
    r = await g(() => window.__game.importSave('{ "kaputt": '));
    assert(!r.ok && /beschädigt|lesbar|JSON|Format/i.test(r.reason), `Fehlermeldung unklar: ${r.reason}`);
    const tampered = ex.content.replace('"gold":', '"gold":9999,"x":');
    r = await g((t) => window.__game.importSave(t), tampered);
    assert(!r.ok, 'Manipulierter Spielstand wurde akzeptiert');
    const newer = ex.content.replace(/"version":\s*\d+/, '"version": 999');
    r = await g((t) => window.__game.importSave(t), newer);
    assert(!r.ok && /neuer/i.test(r.reason), `Versionsmeldung unklar: ${r.reason}`);
  });

  await check('Tag-Nacht: Nachts leuchten Fenster und Laternen', async () => {
    await setTime(22 * 60);
    await teleport('eichenfurt.exterior', 0, 12, Math.PI);
    await frames(4);
    await shot('11_night');
    const night = await g(() => window.__game['world'].sky.nightFactor);
    assert(night > 0.8, `nightFactor ${night}`);
  });

  await check('Keine Konsolenfehler und kein Netzwerkzugriff nach außen', async () => {
    assert(errors.length === 0, errors.slice(0, 10).join('\n'));
  });
} finally {
  await browser.close();
  if (server) server.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} Prüfungen bestanden.`);
for (const f of failed) console.log(`  ✘ ${f.name}: ${f.err}`);
process.exit(failed.length ? 1 : 0);
