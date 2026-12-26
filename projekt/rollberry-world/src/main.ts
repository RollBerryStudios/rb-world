import { classifyGpu, probeGpu } from './engine/perf/gpu';
import { Game } from './game';
import { setAutoQuality } from './settings';
import { beginLaunch, endLaunch, launchStore, markRunning } from './launchGuard';
import type { Quality } from './ui/api';
import { createUI } from './ui';

function fatal(msg: string): void {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#1a120c;color:#e9dcc0;font:18px Georgia,serif;padding:40px;text-align:center;z-index:9999';
  el.textContent = msg;
  document.body.appendChild(el);
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const root = document.getElementById('ui-root') as HTMLElement;

// Grafikleistung grob einstufen (kurzlebiger Prüfkontext) – Startwert der Einstellung „Automatisch“.
// `?quality=low|medium|high|ultra` gibt die automatische Stufe vor (Messläufe, Fehlersuche).
const gpu = probeGpu();

if (!gpu) {
  fatal('Dein Browser unterstützt kein WebGL. „RollBerry World“ benötigt einen aktuellen Browser mit aktivierter Hardwarebeschleunigung.');
} else {
  const forced = new URLSearchParams(location.search).get('quality');
  // vorgegebene Stufe: keine automatische Anhebung darüber hinaus (Messläufe sollen bei ihrer Stufe bleiben)
  if (forced === 'low' || forced === 'medium' || forced === 'high' || forced === 'ultra') setAutoQuality(forced as Quality, 'Per Adresse vorgegeben', forced as Quality);
  else {
    const guess = classifyGpu(gpu);
    setAutoQuality(guess.tier, guess.reason, guess.ceiling);
  }
  // Sicherer Start: endete die letzte Sitzung unerwartet (beim Laden oder kurz danach), eine Stufe niedriger starten
  const store = launchStore();
  const launch = beginLaunch(store);
  // Reguläres Ende: Schließen/Neuladen (pagehide). Im Hintergrund darf der Browser den Tab verwerfen (Mobilgeräte) –
  // das ist kein Absturz, also die Markierung solange entfernen und beim Zurückkehren wieder setzen.
  let runningAt = 0;
  window.addEventListener('pagehide', () => endLaunch(store));
  window.addEventListener('pageshow', (e) => e.persisted && markRunning(store, runningAt || Date.now()));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') endLaunch(store);
    else if (runningAt) markRunning(store, runningAt);
  });
  const ui = createUI();
  const game = new Game(canvas, root, ui);
  game.onMenuReady = () => {
    document.getElementById('boot')?.remove(); // Startanzeige hinter der Zeichenfläche
    runningAt = Date.now();
    if (document.visibilityState !== 'hidden') markRunning(store, runningAt);
  };
  if (launch.safe) game.safeStart = launch.reason;
  game.start().catch((err: unknown) => {
    console.error(err);
    fatal(`Beim Laden ist ein Fehler aufgetreten: ${(err as Error)?.message ?? err}`);
  });
}
