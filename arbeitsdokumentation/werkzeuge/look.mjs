// Rückansicht des Helden (Umhang), im Stand und im Lauf, sowie ein volles Gesprächsbild.
import { start } from './lib.mjs';
const [URL, OUT, TAG = 'a', CLS = 'Kämpfer', DLG = '1'] = process.argv.slice(2);
const t = await start(URL, OUT, { cls: CLS, dpr: 2 });
await t.newGame();
await t.time(13 * 60);
await t.tp('eichenfurt.exterior', 0, 12, Math.PI);
await t.frames(40);
await t.shot(`${TAG}_back`, { x: 490, y: 250, width: 300, height: 320 });
// seitlich: Kamera um die Figur ziehen (rechte Maustaste)
await t.page.mouse.move(640, 300); await t.page.mouse.down({ button: 'right' }); await t.page.mouse.move(820, 300, { steps: 8 }); await t.page.mouse.up({ button: 'right' });
await t.frames(20);
await t.shot(`${TAG}_side`, { x: 490, y: 250, width: 300, height: 320 });
await t.page.keyboard.down('w'); await t.frames(45);
await t.shot(`${TAG}_walk`, { x: 490, y: 250, width: 300, height: 320 });
await t.page.keyboard.up('w'); await t.frames(10);
if (DLG === '1' && await t.talk('berthold')) { await t.frames(60); await t.shot(`${TAG}_dialog`); await t.endDialog(); }
await t.done();
