/**
 * Automatische Anhebung der Qualitätsstufe (Gegenstück zur Absenkung in `Graphics.checkAutoQuality`).
 *
 * Bei einer an die Bildwiederholrate gebundenen Bildrate (60 Bilder/s, vsync) sieht man am Bildabstand nicht, wie viel
 * Reserve die Grafikkarte hat – deshalb nur mit GPU-Zeitmessung (`EXT_disjoint_timer_query_webgl2`). Ohne sie bleibt
 * es bei der erkannten Startstufe (vorsichtig, nie schlechter als vorher).
 *
 * Bedingungen je Messfenster (2 s): volle dynamische Auflösung, Bildabstand im Ziel, GPU- und CPU-Median deutlich
 * unter dem Bildbudget. `needSec` Sekunden am Stück → eine Stufe höher. Danach eine Bewährungszeit: Fällt die
 * Auflösung in dieser Zeit ab, geht es sofort zurück, und die Anhebung ist für die Sitzung gesperrt (ebenso nach
 * jeder automatischen Absenkung) – kein Hin und Her mit Shader-Neuübersetzung.
 */
import { percentile } from './index';

export interface AutoRaiseOptions {
  /** Länge eines Messfensters (s) */
  windowSec: number;
  /** so lange am Stück Reserve, bevor angehoben wird (s) */
  needSec: number;
  /** GPU-Median je Bild unter diesem Wert (ms) – Hoch kostet auf Onboard-Grafik bis etwa das Doppelte von Mittel */
  gpuMs: number;
  /** CPU-Median je Bild unter diesem Wert (ms) – Hoch baut mehr feine Figuren und Deko */
  cpuMs: number;
  /** Bildabstand-Median unter diesem Wert (ms) */
  frameMs: number;
  /** Bewährungszeit nach einer Anhebung (s) */
  probationSec: number;
}

export const AUTO_RAISE_DEFAULTS: AutoRaiseOptions = { windowSec: 2, needSec: 30, gpuMs: 6.5, cpuMs: 8, frameMs: 20, probationSec: 25 };

export type AutoRaiseVerdict = 'none' | 'raise' | 'revert';

export class AutoRaise {
  /** gesperrt (nach automatischer Absenkung oder misslungener Anhebung) – gilt für die Sitzung */
  locked = false;
  /** Sekunden mit Reserve am Stück */
  okSec = 0;
  /** verbleibende Bewährungszeit nach einer Anhebung (s) */
  probation = 0;
  private acc = 0;
  private fullRes = true;
  private readonly gpu: number[] = [];
  private readonly cpu: number[] = [];
  private readonly frame: number[] = [];

  constructor(readonly opts: AutoRaiseOptions = AUTO_RAISE_DEFAULTS) {}

  /** neue Stufe oder neue Umgebung: Fenster verwerfen (Sperre und Bewährung bleiben) */
  reset(): void {
    this.okSec = 0;
    this.clearWindow();
  }

  /** Anhebung für die Sitzung sperren */
  lock(): void {
    this.locked = true;
    this.probation = 0;
    this.reset();
  }

  /**
   * Ein gezeichnetes Bild werten.
   * @param dt Bildabstand (s)
   * @param cpuMs CPU-Zeit des Bildes
   * @param gpuMs seit dem letzten Aufruf eingetroffene GPU-Zeiten (ms)
   * @param scale aktuelle dynamische Auflösung (1 = voll)
   * @param canRaise eine höhere Stufe ist erlaubt (Automatik an, unter der Obergrenze)
   */
  sample(dt: number, cpuMs: number, gpuMs: readonly number[], scale: number, canRaise: boolean): AutoRaiseVerdict {
    if (dt <= 0 || dt > 0.25) return 'none';
    if (this.probation > 0) {
      this.probation -= dt;
      // die neue Stufe schafft das Ziel nicht (dynamische Auflösung fällt deutlich) → zurück, für die Sitzung gesperrt
      if (scale < 0.88) {
        this.lock();
        return 'revert';
      }
    }
    if (this.locked || !canRaise) {
      if (this.okSec || this.acc) this.reset();
      return 'none';
    }
    this.acc += dt;
    this.frame.push(dt * 1000);
    this.cpu.push(cpuMs);
    for (const g of gpuMs) this.gpu.push(g);
    if (scale < 1) this.fullRes = false;
    if (this.acc < this.opts.windowSec) return 'none';
    const o = this.opts;
    const ok =
      this.fullRes &&
      this.gpu.length >= 20 &&
      percentile(this.gpu, 50) < o.gpuMs &&
      percentile(this.gpu, 90) < o.gpuMs * 1.6 &&
      percentile(this.cpu, 50) < o.cpuMs &&
      percentile(this.frame, 50) < o.frameMs;
    const win = this.acc;
    this.clearWindow();
    this.okSec = ok ? this.okSec + win : 0;
    if (this.okSec < o.needSec) return 'none';
    this.okSec = 0;
    this.probation = o.probationSec;
    return 'raise';
  }

  private clearWindow(): void {
    this.acc = 0;
    this.fullRes = true;
    this.gpu.length = this.cpu.length = this.frame.length = 0;
  }
}
