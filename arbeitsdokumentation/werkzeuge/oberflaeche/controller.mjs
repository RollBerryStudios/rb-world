// Bedienung nur mit vorgetäuschtem Controller: node controller.mjs <spiel.html|url> a|b   (a: Heldenerschaffung, b: Fenster)
import * as L from '../referenz/lib.mjs';
const [url, part = 'a'] = process.argv.slice(2);
const s = await L.open(url, { size: [1280, 720], quality: 'low' }), { page, g } = s;
await page.evaluate(() => { const pad = { id: 'Prüfpad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], timestamp: 1, buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }; window.__pad = pad; navigator.getGamepads = () => [pad]; window.dispatchEvent(new Event('gamepadconnected')); });
const pad = async (...bs) => { for (const b of bs) { await g((b) => { const x = window.__pad.buttons[b]; x.pressed = true; x.value = 1; }, b); await page.waitForTimeout(100); await g((b) => { const x = window.__pad.buttons[b]; x.pressed = false; x.value = 0; }, b); await page.waitForTimeout(100); } };
const U = 12, D = 13, Li = 14, R = 15, A = 0, B = 1, START = 9;
const act = () => g(() => { const a = document.activeElement; if (!a || a === document.body) return '-'; return `[${(a?.className || a?.tagName || '').toString().slice(0, 30)}] ${(a?.innerText || a?.value || '').replace(/\s+/g, ' ').slice(0, 34)}`; });
const go = async (n, max = 40, k = D) => { for (let i = 0; i < max; i++) { if ((await act()).includes(n)) return true; await pad(k); } console.log('nicht erreicht:', n, await act()); return false; };
const top = () => g(() => [...document.querySelectorAll('.ui-layers > *')].map((e) => e.className.slice(0, 40)).join(' + ') || '-');
if (part === 'a') {
  await pad(D); await go('Neues Spiel', 6); await pad(A); await page.waitForTimeout(900); console.log('Modus', await g(() => window.__game.debug.mode()));
  await go('Zwerg'); await pad(A); console.log('Volk gewählt', await act(), await g(() => document.querySelector('.cr__race.is-active')?.innerText));
  await g(() => { window.__pad.axes[2] = 1; }); await page.waitForTimeout(500); await g(() => { window.__pad.axes[2] = 0; });
  await go('Weiter'); await pad(A); console.log('nach Weiter', await g(() => document.querySelector('.cr__tabs .is-active')?.innerText), await act());
  await go('Weiblich'); await pad(A); console.log('Körperbau', await act()); for (let i = 0; i < 14 && !(await act()).includes('ui-range'); i++) await pad(D); const v = await act(); await pad(R, R); console.log('Regler', v, '→', await act());
  for (let i = 0; i < 40 && !(await act()).includes('ui-select'); i++) await pad(D); const f = await act(); await pad(R); console.log('Liste', f, '→', await act(), await g(() => document.activeElement.value));
  for (let i = 0; i < 5; i++) { if (await g(() => document.querySelector('.cr__next')?.style.display === 'none')) break; await go('Weiter', 90, U); await pad(A); await page.waitForTimeout(100); }
  console.log('Schritt', await g(() => document.querySelector('.cr__tabs .is-active')?.innerText), await act()); await go('Abenteuer beginnen', 40, U); await pad(A); await page.waitForTimeout(400); console.log('ohne Namen:', await g(() => document.querySelector('.cr__error')?.innerText), await act()); await go('Vorschlag', 60); await pad(A); for (let i = 0; i < 6; i++) { if (await g(() => document.querySelector('.cr__next')?.style.display === 'none')) break; await go('Weiter', 90, U); await pad(A); await page.waitForTimeout(80); } await go('Abenteuer beginnen', 40, U); await pad(A); await page.waitForTimeout(2500); console.log('Meldung', await g(() => document.querySelector('.cr__error')?.innerText), 'Modus', await g(() => window.__game.debug.mode()));
} else {
  await L.setQuality(s, 'low', { showHints: false }); await L.newGame(s); await L.place(s, { minute: 840, x: 0, z: 12, yaw: Math.PI }, 800);
  const open = async (n) => { await pad(START); await page.waitForTimeout(150); await go(n, 10); await pad(A); await page.waitForTimeout(250); };
  await open('Tagebuch'); await pad(A); console.log('Tagebuch A →', await g(() => [document.querySelector('.jrn__track')?.innerText, window.__game.trackedQuest()])); await pad(A, B);
  await g(() => { window.__game.debug.state().character.hero.xp = 400; }); await open('Held'); await page.waitForTimeout(300); await pad(A); await page.waitForTimeout(300); console.log('Held A →', await top()); await pad(B); if ((await top()) !== '-') await pad(B);
  await open('Einstellungen'); await go('Ton', 12); await pad(A); console.log('Ton', await act()); for (let i = 0; i < 12 && !(await act()).includes('ui-range'); i++) await pad(D); const v = await act(); await pad(Li, Li); console.log('Regler', v, '→', await act(), await g(() => window.__game.settings.masterVolume)); await pad(D); console.log('weiter runter', await act());
  await page.locator('.ui-tab', { hasText: 'Anzeige' }).first().focus(); await pad(A); for (let i = 0; i < 12 && !(await act()).includes('ui-toggle'); i++) await pad(D); const t = await g(() => [document.activeElement.ariaLabel, document.activeElement.ariaChecked]); await pad(A); console.log('Schalter', t, '→', await g(() => [document.activeElement.ariaLabel, document.activeElement.ariaChecked]));
}
console.log('Fehler', s.errors.filter((e) => !/404/.test(e))); await s.browser.close();
