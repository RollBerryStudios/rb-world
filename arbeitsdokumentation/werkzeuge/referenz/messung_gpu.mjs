// Grafikzeit auf der echten Karte: eingebauter Leistungstest (F9) ohne Bildratengrenze, mehrere Fassungen im selben Lauf.
//   node messung_gpu.mjs name=datei.html [name2=datei2.html …] [stufen=high,ultra] [groessen=1920x1080,2560x1440] [runden=2] [messzeit=2500]
// Fassungen wechseln sich je Runde ab (nacheinander, nie gleichzeitig – sie teilen sich eine Karte). Ausgabe: Median der
// Grafikzeit je Szene in ms, kleinster Wert über die Runden; dahinter Bilder je Sekunde.
import { writeFileSync } from 'node:fs';
import { open, setQuality } from './lib.mjs';
const opt = { stufen: 'high', groessen: '1920x1080', runden: '1', json: '', messzeit: '2500' }, files = [];
for (const a of process.argv.slice(2)) { const i = a.indexOf('='), k = a.slice(0, i), v = a.slice(i + 1); if (k in opt) opt[k] = v; else files.push([k, v]); }
if (!files.length) { console.error('Aufruf: node messung_gpu.mjs name=datei.html … [stufen=high] [groessen=1920x1080] [runden=1] [json=ziel.json]'); process.exit(2); }
const res = {}; let info = '';
for (let r = 0; r < +opt.runden; r++) for (const [name, file] of r % 2 ? [...files].reverse() : files) {
  const s = await open(file, { size: [1920, 1080], uncapped: true });
  info = `${s.card}, Chromium ${s.kanal}`;
  for (const q of opt.stufen.split(',')) for (const size of opt.groessen.split(',')) {
    await setQuality(s, q); await s.page.waitForTimeout(400);
    const rep = await s.g(([size, sampleMs]) => window.__game.debug.benchmark({ split: false, size, sampleMs, warmMs: 1200 }), [size.split('x').map(Number), +opt.messzeit]);
    for (const sc of rep.report.scenes) { const key = `${q} ${size}`, c = (((res[key] ??= {})[sc.title ?? sc.id] ??= {})[name] ??= { gpu: [], fps: [], cpu: [] }); c.gpu.push(sc.gpuMs ?? sc.gpu?.median ?? NaN); c.fps.push(sc.fps ?? NaN); c.cpu.push(sc.cpuMs ?? NaN); }
    if (!res.roh) res.roh = rep.report.scenes[0];
  }
  if (s.errors.length) console.log(name, 'Fehler:', s.errors.slice(0, 3));
  await s.browser.close();
}
const { roh, ...tab } = res;
console.log(info);
for (const [key, scenes] of Object.entries(tab)) { console.log('\n' + key); for (const [sc, by] of Object.entries(scenes)) console.log('  ' + sc.padEnd(34), Object.entries(by).map(([n, v]) => `${n}: ${Math.min(...v.gpu).toFixed(2)} ms, ${Math.round(Math.max(...v.fps))} B/s`).join('   ')); }
if (opt.json) writeFileSync(opt.json, JSON.stringify({ info, tab, roh }, null, 1));
if (process.env.RB_ROH) console.log(JSON.stringify(roh).slice(0, 1500));
