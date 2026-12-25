// Kontaktbogen der Figuren in der Heldenerschaffung: Ganzkörper und Gesicht für mehrere Völker.
import { start } from './lib.mjs';
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const [URL, OUT, TAG = 'a'] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.openCreator();
const races = ['Mensch', 'Zwerg', 'Hochelf', 'Ork'];
for (const view of ['Ganzkörper', 'Gesicht']) {
  for (const r of races) {
    await t.page.locator('.cr__race', { hasText: r }).first().click();
    await t.frames(3);
    await t.page.locator('button', { hasText: view }).first().click();
    await t.frames(24);
    await t.shot(`${TAG}_${view === 'Gesicht' ? 'face' : 'body'}_${r}`, { x: 620, y: 150, width: 520, height: 470 });
  }
}
await t.done();
