/**
 * Zeitaufteilung je Bild nach Spielteilen (nur während des Leistungstests aktiv, sonst kostenlos).
 *
 * `mark(name)` beendet den laufenden Abschnitt und beginnt den nächsten; `end()` schließt ab. Damit lässt sich ein
 * langer Ablauf (Spiel-Aktualisierung) mit wenigen Zeilen in Abschnitte teilen, ohne jede Stelle zu klammern.
 * Ergebnis: Millisekunden je gezeichnetem Bild (Mittelwert) je Abschnitt.
 */
export class SectionProfiler {
  enabled = false;
  private readonly acc = new Map<string, number>();
  private frames = 0;
  private cur = '';
  private t = 0;

  mark(name: string): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (this.cur) this.acc.set(this.cur, (this.acc.get(this.cur) ?? 0) + (now - this.t));
    this.cur = name;
    this.t = now;
  }

  end(): void {
    this.mark('');
  }

  /** Zeit eines Abschnitts direkt hinzufügen (z. B. gemessen um einen fremden Aufruf) */
  add(name: string, ms: number): void {
    if (this.enabled) this.acc.set(name, (this.acc.get(name) ?? 0) + ms);
  }

  frame(): void {
    if (this.enabled) this.frames++;
  }

  reset(): void {
    this.acc.clear();
    this.frames = 0;
    this.cur = '';
  }

  /** Abschnitte absteigend nach Zeit je Bild (ms, eine Nachkommastelle) */
  report(): { name: string; ms: number }[] {
    const n = Math.max(1, this.frames);
    return [...this.acc.entries()].map(([name, v]) => ({ name, ms: Math.round((v / n) * 100) / 100 })).sort((a, b) => b.ms - a.ms);
  }
}

/** gemeinsamer Profiler (Spiel, Welt, Grafik) */
export const sections = new SectionProfiler();
