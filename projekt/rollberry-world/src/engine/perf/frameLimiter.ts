/**
 * Bildratenbegrenzung (gängige Praxis bei Konsolen- und PC-Spielen, besonders für Laptops):
 *
 * - **Gleichmäßiger Takt:** Schafft der Rechner 60 Bilder/s nicht, springt der Bildabstand zwischen 16,7 und 33,3 ms
 *   (Bildwiederholung) – das wirkt ruckeliger als stabile 30. „Automatisch“ begrenzt dann auf 30 Bilder/s und gibt
 *   die Reserve der dynamischen Auflösung (schärferes Bild). Hat der Rechner wieder klar Luft, geht es zurück auf 60.
 * - **Akku schonen:** Im Akkubetrieb begrenzt „Automatisch“ auf 30 Bilder/s (halbe Grafik- und CPU-Arbeit,
 *   kühlere Geräte, längere Laufzeit). Am Netzteil wieder 60.
 * - **Hohe Bildwiederholraten:** „Automatisch“ begrenzt auf 60, auch an 120/144-Hz-Bildschirmen.
 *
 * Feste Wahl: 30, 60 oder unbegrenzt (Bildwiederholrate). Reine Logik, ohne three.js – getestet in tests/mechanics.
 */
export type FrameLimitSetting = 'auto' | '30' | '60' | 'off';

export type FrameCapReason = 'setting' | 'battery' | 'steady' | 'default';

export interface FrameLimiterOptions {
  /** Messfenster (s) */
  windowSec: number;
  /** unter dieser Bildrate (ungebremst) gilt ein Fenster als „zu langsam für 60“ */
  slowFps: number;
  /** so lange am Stück zu langsam → 30 (s) */
  lockSec: number;
  /** Arbeitszeit je Bild (max. aus CPU und GPU, ms), unter der 60 sicher gehalten werden */
  headroomMs: number;
  /** ohne GPU-Messung strengere Schwelle nur über die CPU-Zeit (ms) */
  headroomCpuOnlyMs: number;
  /** so lange am Stück Reserve → zurück auf 60 (s) */
  unlockSec: number;
}

export const FRAME_LIMITER_DEFAULTS: FrameLimiterOptions = { windowSec: 1, slowFps: 48, lockSec: 8, headroomMs: 11, headroomCpuOnlyMs: 7, unlockSec: 20 };

export class FrameLimiter {
  setting: FrameLimitSetting = 'auto';
  /** läuft das Gerät auf Akku (Battery Status API; unbekannt = nein) */
  onBattery = false;
  private autoCap: 30 | 60 = 60;
  private acc = 0;
  private frames = 0;
  private cpuAcc = 0;
  private gpuAcc = 0;
  private gpuN = 0;
  private slowSec = 0;
  private headroomSec = 0;
  private clock = 0;
  private unlockedAt = -Infinity;
  /** zweimal kurz hintereinander zurück auf 30 → für diese Sitzung bei 30 bleiben (kein Hin und Her) */
  private stuck = false;

  constructor(readonly opts: FrameLimiterOptions = FRAME_LIMITER_DEFAULTS) {}

  /** Obergrenze der Bildrate im Spiel (0 = unbegrenzt, also Bildwiederholrate) */
  get cap(): number {
    switch (this.setting) {
      case '30':
        return 30;
      case '60':
        return 60;
      case 'off':
        return 0;
      default:
        return this.onBattery ? 30 : this.autoCap;
    }
  }

  get reason(): FrameCapReason {
    if (this.setting !== 'auto') return 'setting';
    if (this.onBattery) return 'battery';
    return this.autoCap === 30 ? 'steady' : 'default';
  }

  /** Messung neu beginnen (Szenenwechsel, Qualitätswechsel) – die Wahl selbst bleibt */
  reset(): void {
    this.acc = this.frames = this.cpuAcc = this.gpuAcc = this.gpuN = 0;
    this.slowSec = this.headroomSec = 0;
  }

  /**
   * Ein gezeichnetes Bild im Spiel werten.
   * @param dt Bildabstand (s)
   * @param cpuMs CPU-Zeit des Bildes
   * @param gpuMs GPU-Zeit (Median der letzten Bilder) oder NaN
   * @returns true, wenn sich `cap` geändert hat
   */
  sample(dt: number, cpuMs: number, gpuMs: number): boolean {
    if (this.setting !== 'auto' || this.onBattery) return false;
    if (dt <= 0 || dt > 0.25) return false;
    this.clock += dt;
    this.acc += dt;
    this.frames++;
    this.cpuAcc += cpuMs;
    if (Number.isFinite(gpuMs)) {
      this.gpuAcc += gpuMs;
      this.gpuN++;
    }
    if (this.acc < this.opts.windowSec) return false;
    const fps = this.frames / this.acc;
    const cpu = this.cpuAcc / this.frames;
    const gpu = this.gpuN ? this.gpuAcc / this.gpuN : NaN;
    const win = this.acc;
    this.acc = this.frames = this.cpuAcc = this.gpuAcc = this.gpuN = 0;
    const o = this.opts;
    if (this.autoCap === 60) {
      this.slowSec = fps < o.slowFps ? this.slowSec + win : 0;
      if (this.slowSec >= o.lockSec) {
        this.autoCap = 30;
        this.slowSec = 0;
        this.headroomSec = 0;
        // kurz nach einer Rückkehr schon wieder zu langsam: bei 30 bleiben
        if (this.clock - this.unlockedAt < 60) this.stuck = true;
        return true;
      }
      return false;
    }
    if (this.stuck) return false;
    const headroom = Number.isFinite(gpu) ? Math.max(cpu, gpu) < o.headroomMs : cpu < o.headroomCpuOnlyMs;
    this.headroomSec = headroom ? this.headroomSec + win : 0;
    if (this.headroomSec >= o.unlockSec) {
      this.autoCap = 60;
      this.headroomSec = 0;
      this.slowSec = 0;
      this.unlockedAt = this.clock;
      return true;
    }
    return false;
  }
}
