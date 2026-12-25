import { start } from './lib.mjs';
const [URL, OUT] = process.argv.slice(2);
const t = await start(URL, OUT);
await t.openCreator();
await t.page.locator('button', { hasText: 'Gesicht' }).first().click();
await t.frames(30);
await t.shot('creator_face', { x: 480, y: 0, width: 800, height: 720 });
await t.finishCreator();
const EXT = 'eichenfurt.exterior';
await t.time(12 * 60);
// Baum am Feld (Standpunkt nahe der Eiche)
await t.tp(EXT, -24, 50, 0.9);
await t.frames(8);
await t.shot('tree_near');
await t.tp(EXT, 60, -40, 2.2);
await t.frames(8);
await t.shot('forest_edge');
await t.done();
