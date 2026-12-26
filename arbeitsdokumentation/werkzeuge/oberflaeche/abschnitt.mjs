// Prüfstand dev/ui.html (Vite auf Port 5199): abgeschnittener Text und Knöpfe außerhalb des Fensters. node abschnitt.mjs <breite> <höhe>
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.RB_PLAYWRIGHT + '/package.json')('playwright');
const views = ['inventory', 'character', 'character&tab=origin', 'character&ready=1', 'journal', 'map', 'trade', 'dialog', 'container', 'document', 'settings', 'saves', 'help', 'pause', 'menu', 'hud&banner=1&noticed=1', 'levelup&from=2', 'setup&race=human', 'creator&tab=origin', 'creator&tab=look', 'creator&tab=class', 'creator&tab=background', 'creator&tab=summary'];
const [w, h] = process.argv.slice(2).map(Number); const b = await chromium.launch({ channel: 'chrome' }); const seen = new Set();
await Promise.all([0, 1, 2].map(async (k) => { const page = await b.newPage({ viewport: { width: w, height: h } });
  for (let i = k; i < views.length; i += 3) { await page.goto('http://localhost:5199/dev/ui.html?screen=' + views[i]); await page.waitForTimeout(1500);
    const r = await page.evaluate(() => { const out = [], W = innerWidth, H = innerHeight; for (const e of document.querySelectorAll('.ui-root *')) { if (!e.offsetParent || !e.childNodes.length) continue; const c = getComputedStyle(e); if (c.visibility !== 'visible') continue; const txt = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); const q = e.getBoundingClientRect(); if (!q.width) continue;
      if (txt && c.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) out.push('gekürzt: ' + e.className + ' „' + e.innerText.slice(0, 30) + '“');
      if ((txt || e.tagName === 'BUTTON') && (q.right > W + 1 || q.left < -1)) out.push('seitlich raus: ' + e.className + ' „' + e.innerText.slice(0, 30) + '“');
      if (e.tagName === 'BUTTON' && q.bottom > H + 1) { let p = e.parentElement, s = false; for (; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) s = true; if (!s) out.push('unten raus: ' + e.className + ' „' + e.innerText.slice(0, 30) + '“'); } } return [...new Set(out)].slice(0, 6); });
    seen.add(views[i]); if (r.length) console.log(w + 'x' + h, views[i], r); } await page.close(); }));
console.log(w + 'x' + h, 'geprüft', seen.size); await b.close();
