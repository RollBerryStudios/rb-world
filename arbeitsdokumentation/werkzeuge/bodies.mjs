// Körperformen in der Heldenerschaffung: vier Klassen (Kleidung), je Ansicht von vorn und schräg.
import { start } from './lib.mjs';
const [URL, OUT, TAG = 'a'] = process.argv.slice(2);
const t = await start(URL, OUT, { dpr: 1.5 });
await t.openCreator();
const classes = (process.argv[5] || 'Kämpfer,Magier,Schurke,Barde').split(',');
await t.page.locator('button', { hasText: 'Ganzkörper' }).first().click();
for (const c of classes) {
  await t.tab('Klasse');
  await t.page.locator('.hero-class', { hasText: c }).first().click();
  await t.frames(20);
  await t.shot(`${TAG}_${c}_front`, { x: 700, y: 170, width: 360, height: 420 });
  // schräg von vorn: Bühne ziehen
  await t.page.mouse.move(880, 380); await t.page.mouse.down(); await t.page.mouse.move(960, 380, { steps: 6 }); await t.page.mouse.up();
  await t.frames(16);
  await t.shot(`${TAG}_${c}_side`, { x: 700, y: 170, width: 360, height: 420 });
  await t.page.mouse.move(880, 380); await t.page.mouse.down(); await t.page.mouse.move(800, 380, { steps: 6 }); await t.page.mouse.up();
  await t.frames(6);
}
await t.done();
