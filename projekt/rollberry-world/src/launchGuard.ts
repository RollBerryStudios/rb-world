/**
 * Sicherer Start (gängige Praxis: „Abgesicherter Modus“ nach einem abgebrochenen Start).
 *
 * Beim Laden wird eine Markierung gesetzt, im Hauptmenü auf „läuft“ umgestellt und beim regulären Schließen oder
 * Neuladen der Seite (`pagehide`) entfernt. Findet der nächste Start noch eine Markierung, endete die letzte Sitzung
 * unerwartet: beim Laden (Absturz des Tabs, Grafiktreiber, zu wenig Speicher) oder kurz danach. Dann startet das
 * Spiel eine Grafikstufe niedriger und sagt das – statt erneut an derselben Stelle zu scheitern.
 */
const KEY = 'eichenfurt.launch';
/** Absturz so kurz nach dem Hauptmenü gilt noch als Startproblem (ms) */
const EARLY_MS = 3 * 60 * 1000;

interface LaunchRecord {
  stage: 'loading' | 'running';
  t: number;
}

export interface LaunchCheck {
  safe: boolean;
  /** kurze Begründung für die Anzeige */
  reason: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function read(s: Store | null): LaunchRecord | null {
  try {
    const raw = s?.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as LaunchRecord;
    return (r.stage === 'loading' || r.stage === 'running') && typeof r.t === 'number' ? r : null;
  } catch {
    return null;
  }
}

function write(s: Store | null, r: LaunchRecord | null): void {
  try {
    if (!s) return;
    if (r) s.setItem(KEY, JSON.stringify(r));
    else s.removeItem(KEY);
  } catch {
    /* Speicher gesperrt (privates Fenster) – dann eben ohne sicheren Start */
  }
}

/** Beim Seitenstart: vorige Sitzung prüfen und die neue als „lädt“ markieren */
export function beginLaunch(s: Store | null, now = Date.now()): LaunchCheck {
  const prev = read(s);
  write(s, { stage: 'loading', t: now });
  if (prev?.stage === 'loading') return { safe: true, reason: 'Der letzte Start wurde beim Laden unerwartet beendet' };
  if (prev?.stage === 'running' && now - prev.t < EARLY_MS) return { safe: true, reason: 'Das Spiel wurde kurz nach dem letzten Start unerwartet beendet' };
  return { safe: false, reason: '' };
}

/** Hauptmenü erreicht (bzw. Seite aus dem Zwischenspeicher zurück) */
export function markRunning(s: Store | null, now = Date.now()): void {
  write(s, { stage: 'running', t: now });
}

/** Seite regulär verlassen (Schließen, Neuladen, Wegnavigieren) */
export function endLaunch(s: Store | null): void {
  write(s, null);
}

/** localStorage, falls nutzbar */
export function launchStore(): Store | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
