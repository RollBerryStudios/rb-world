// Gesichter in der Heldenerschaffung (Ansicht „Gesicht“) für mehrere Völker.
import { start } from './lib.mjs';
const [URL, OUT, TAG = 'a', RACES = 'Mensch,Elf,Zwerg,Ork'] = process.argv.slice(2);
const t = await start(URL, OUT, { dpr: 2 });
await t.openCreator();
for (const r of RACES.split(',')) {
  await t.page.locator('.cr__tabs button').first().click(); await t.frames(2);
  const b = t.page.locator('.cr__race', { hasText: r }).first();
  if (!(await b.count())) { t.log('Volk fehlt', r); continue; }
  await b.click(); await t.frames(6);
  await t.page.locator('button', { hasText: 'Gesicht' }).first().click();
  await t.frames(30);
  await t.shot(`${TAG}_${r}`, { x: 700, y: 150, width: 360, height: 360 });
}
await t.done();
