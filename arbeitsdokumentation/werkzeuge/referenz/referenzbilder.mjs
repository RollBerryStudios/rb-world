// Zwölf feste Referenzbilder ohne Oberfläche, 1920×1080, auf der echten Grafikkarte: sechs Orte, vier Gesichter, zwei
// Nachtszenen. Maßstab für jede Etappe aus docs/PLAN_AAA.md – alt und neu mit demselben Aufruf erzeugen und vergleichen.
//   node referenzbilder.mjs <einzeldatei.html|http://…> <zielordner> [ultra|high|medium|low] [nur=01,07]
// Zwei Browser laufen nebeneinander (rund 40 s). Meldet je Bild den Anteil fast schwarzer und ausgebrannter Bildpunkte
// und leere Texturen; Rückgabewert 1 bei Fehlern in der Konsole, Netzzugriff oder leeren Texturen.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { leave, newGame, open, place, setQuality, shot, talk } from './lib.mjs';
const [target, out, q = 'high', only = ''] = process.argv.slice(2);
if (!out) { console.error('Aufruf: node referenzbilder.mjs <einzeldatei.html|url> <zielordner> [stufe] [nur=01,07]'); process.exit(2); }
mkdirSync(out, { recursive: true });
const PI = Math.PI;
const BILDER = [
  ['01_markt_mittag', { minute: 720, x: 0, z: 12, yaw: PI, pitch: 0.22 }],
  ['02_gasse_nachmittag', { minute: 1000, x: -9, z: -11, yaw: PI }],
  ['03_alte_warte_morgen', { minute: 540, x: 129, z: -133, yaw: 3.6, pitch: 0.12 }],
  ['04_taverne_abend', { minute: 1200, area: 'eichenfurt.tavern', x: 0, z: 2, yaw: PI, pitch: 0.25 }],
  ['05_schmiede_vormittag', { minute: 660, area: 'eichenfurt.smithy', x: 0, z: 1, yaw: PI, pitch: 0.25 }],
  ['06_tempel_vormittag', { minute: 660, area: 'eichenfurt.temple', x: 0, z: 3.4, yaw: PI, pitch: 0.12 }],
  ['07_berthold', { npc: 'berthold', minute: 720 }],
  ['08_aldric', { npc: 'aldric', minute: 660 }],
  ['09_elinor', { npc: 'elinor', minute: 660 }],
  ['10_allanon', { npc: 'allanon', minute: 540 }],
  ['11_markt_nacht', { minute: 1350, x: 0, z: 12, yaw: PI, pitch: 0.18 }],
  ['12_markt_gewitter', { minute: 1230, x: 0, z: 12, yaw: PI, pitch: 0.18, storm: true }],
].filter(([n]) => !only || only.replace('nur=', '').split(',').some((k) => n.startsWith(k)));
async function run(list) {
  if (!list.length) return null;
  const s = await open(target, { quality: q }); await setQuality(s, q); await newGame(s);
  const rows = [];
  for (const [name, o] of list) {
    if (o.npc && !(await talk(s, o.npc, o.minute))) { rows.push([name, 'Figur nicht erreichbar']); s.errors.push(name + ': Figur nicht erreichbar'); continue; }
    if (!o.npc) await place(s, o);
    rows.push([name, await shot(s, join(out, name + '.png'))]);
    if (o.npc) await leave(s);
  }
  const empty = await s.g(() => { const c = new OffscreenCanvas(8, 8), x = c.getContext('2d', { willReadFrequently: true }), seen = new Set(), bad = []; window.__game.world.scene.traverse((o) => { for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) for (const k of ['map', 'bumpMap', 'normalMap', 'roughnessMap']) { const t = m[k]; if (!t?.image || seen.has(t) || t.isDataTexture || t.isDataArrayTexture) continue; seen.add(t); try { x.clearRect(0, 0, 8, 8); x.drawImage(t.image, 0, 0, 8, 8); if (!x.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 === 3 && v)) bad.push(t.name || t.uuid); } catch { bad.push((t.name || t.uuid) + ' unlesbar'); } } }); return bad; });
  await s.browser.close();
  return { rows, empty, errors: s.errors, net: s.net, card: s.card, version: s.version, kanal: s.kanal };
}
const half = Math.ceil(BILDER.length / 2), r = (await Promise.all([run(BILDER.slice(0, half)), run(BILDER.slice(half))])).filter(Boolean);
console.log(`Version ${r[0].version}, Stufe ${q}, ${r[0].card}, Chromium ${r[0].kanal}`);
const rows = r.flatMap((x) => x.rows), errors = r.flatMap((x) => x.errors), net = r.flatMap((x) => x.net), empty = [...new Set(r.flatMap((x) => x.empty))];
for (const [n, v] of rows) console.log(n.padEnd(24), typeof v === 'string' ? v : `fast schwarz ${v.schwarz} %   ausgebrannt ${v.ausgebrannt} %   mittlere Helligkeit ${v.hell}`);
console.log(`Fehler ${errors.length}${errors.length ? ': ' + errors.slice(0, 4).join(' | ').slice(0, 600) : ''}, Netzzugriffe ${net.length}, leere Texturen ${empty.length ? empty.join(', ') : 0}`);
writeFileSync(join(out, 'werte.json'), JSON.stringify({ version: r[0].version, stufe: q, karte: r[0].card, browser: r[0].kanal, bilder: Object.fromEntries(rows), errors, net, empty }, null, 1));
process.exit(errors.length || net.length || empty.length ? 1 : 0);
