// Bilder der Prüfseiten in dev/ aufnehmen und zu einem Bogen zusammensetzen (vier Seiten zugleich).
// node figs.mjs <bogen> <spalten> <breite> <höhe> <seite> name=abfrage …
//   z. B. node figs.mjs roben 1 2000 420 motion "gehen=body=robe_scholar&act=walk&times=0,0.2,0.4&cols=3&angle=1.57"
// Braucht den Entwicklungsserver (npm run dev -- --port 5173; anderer Port über PORT=…). Ausgabe nach ./shots/.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
mkdirSync('shots', { recursive: true });
const [out, cols, w, h, seite, ...qs] = process.argv.slice(2);
const b = await chromium.launch(process.env.RB_SOFTWARE ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : { channel: process.env.RB_KANAL || 'chrome', args: ['--ignore-gpu-blocklist'] });
const names = [], jobs = qs.map((a, i) => { const k = a.indexOf('='); names.push(a.slice(0, k)); return { n: a.slice(0, k), q: a.slice(k + 1), i }; });
const run = async () => {
  for (let j; (j = jobs.shift()); ) {
    const p = await b.newPage({ viewport: { width: +w, height: +h } });
    const err = [];
    p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
    await p.goto(`http://localhost:${process.env.PORT || 5173}/dev/${seite}.html?${j.q}`, { waitUntil: 'load' });
    await p.waitForFunction('window.__ready===true', undefined, { timeout: 60000 }).catch(() => err.push('TIMEOUT'));
    await p.screenshot({ path: `shots/${j.n}.png` });
    if (err.length) console.log(j.n, err.slice(0, 3).join(' | ').slice(0, 600));
    await p.close();
  }
};
await Promise.all([run(), run(), run(), run()]);
await b.close();
console.log(execFileSync('python3', [join(dirname(fileURLToPath(import.meta.url)), 'sheet.py'), out, cols, ...names]).toString());
