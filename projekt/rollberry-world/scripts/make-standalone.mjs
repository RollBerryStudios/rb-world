// Erzeugt eine einzelne, vollständig eigenständige HTML-Datei: dist/rollberry-world-standalone.html –
// JavaScript, CSS und Schriften werden eingebettet. Die Datei funktioniert ohne Server und ohne Netzwerk
// (Doppelklick genügt).
//
// Der normale Build (dist/) ist in Blöcke aufgeteilt (three.js, nachgeladene Teile). Eingebettete Module können
// aber von file:// nichts nachladen – daher baut dieses Skript zusätzlich im Modus „standalone“ ein einziges
// Skript ohne Aufteilung in ein Hilfsverzeichnis und bettet dieses ein.
//
// Aufruf: node scripts/make-standalone.mjs [zielverzeichnis=dist]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { build } from 'vite';

const dist = resolve(process.argv[2] ?? 'dist');
const tmp = resolve('node_modules/.cache/standalone-build');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

await build({ mode: 'standalone', logLevel: 'warn', build: { outDir: tmp, emptyOutDir: true } });

const htmlPath = join(tmp, 'index.html');
if (!existsSync(htmlPath)) {
  console.error('Standalone-Build fehlgeschlagen: index.html fehlt.');
  process.exit(1);
}
let html = readFileSync(htmlPath, 'utf8');

const mime = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', png: 'image/png', svg: 'image/svg+xml' };
function inlineUrls(css, baseDir) {
  return css.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, url) => {
    if (url.startsWith('data:') || url.startsWith('http')) return m;
    const file = resolve(baseDir, url);
    if (!existsSync(file)) return m;
    const ext = file.split('.').pop();
    return `url(data:${mime[ext] ?? 'application/octet-stream'};base64,${readFileSync(file).toString('base64')})`;
  });
}

// CSS einbetten
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (m, href) => {
  const file = resolve(tmp, href);
  const css = inlineUrls(readFileSync(file, 'utf8'), dirname(file));
  return `<style>${css}</style>`;
});
// Modulvorladen entfernen (alles ist eingebettet)
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
// JS einbetten
let scripts = 0;
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (m, src) => {
  scripts++;
  const js = readFileSync(resolve(tmp, src), 'utf8').replace(/<\/script/g, '<\\/script');
  if (/\bimport\s*\(\s*["']\.\//.test(js) || /^import\s.+from\s*["']\.\//m.test(js)) {
    console.error('Standalone: Skript lädt noch Dateien nach – Einbetten nicht möglich.');
    process.exit(1);
  }
  return `<script type="module">${js}</script>`;
});
if (!scripts) {
  console.error('Standalone: kein Skript gefunden.');
  process.exit(1);
}
mkdirSync(dist, { recursive: true });
const out = join(dist, 'rollberry-world-standalone.html');
writeFileSync(out, html);
rmSync(tmp, { recursive: true, force: true });
console.log(`Eigenständige Datei erstellt: ${out} (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
