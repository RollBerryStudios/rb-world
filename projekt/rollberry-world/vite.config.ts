import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

/**
 * Legt neben jede Text-Datei des Builds eine vorkomprimierte .gz- und .br-Fassung (für statische Server wie
 * nginx `gzip_static`/`brotli_static`). Nur Node-Bordmittel, keine zusätzlichen Abhängigkeiten.
 */
function precompress(): Plugin {
  let outDir = 'dist';
  return {
    name: 'rollberry-precompress',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir).flatMap((f) => {
          const p = join(dir, f);
          return statSync(p).isDirectory() ? walk(p) : [p];
        });
      for (const file of walk(outDir)) {
        if (!/\.(js|css|html|svg|json)$/.test(file) || /standalone/.test(file)) continue;
        const buf = readFileSync(file);
        if (buf.length < 1024) continue;
        writeFileSync(`${file}.gz`, gzipSync(buf, { level: 9 }));
        writeFileSync(`${file}.br`, brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }));
      }
    },
  };
}

// Relative Basis, damit der Build aus jedem Verzeichnis (auch ohne Netzwerk) ausgeliefert werden kann.
// Modus „standalone“ (scripts/make-standalone.mjs): ein einziges Skript ohne Nachladen, zum Einbetten in eine HTML-Datei.
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    base: './',
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 3000,
      assetsInlineLimit: 0,
      sourcemap: false,
      reportCompressedSize: false,
      rolldownOptions: {
        output: {
          // three.js als eigener, selten wechselnder Block (Browser-Cache); dynamische Importe → eigene Blöcke
          codeSplitting: standalone ? false : { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
        },
      },
    },
    plugins: standalone ? [] : [precompress()],
    server: { port: 5173 },
  };
});
