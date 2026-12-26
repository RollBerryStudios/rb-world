/**
 * Leistungstest im Spiel – für Messungen auf echter Hardware (insbesondere Onboard-Grafik).
 *
 * Ablauf (gesteuert vom Spiel über `BenchHost`): Wegwerf-Spielstand, feste Auflösung (Standard 1920×1080 wie ein
 * typischer Laptop-Bildschirm, unabhängig von der Fenstergröße), dynamische Auflösung aus, dann je Szene
 * Aufwärmen und Messen. Optional eine Kostenaufteilung: dieselbe Szene mit einzeln abgeschalteten Teilen (halbe
 * Auflösung, ohne Nachbearbeitung, ohne Schatten, ohne Figuren, ohne Natur, nur ein Punktlicht) – zeigt, ob die
 * Grafik an Pixeln (Füllrate/Bandbreite), Geometrie oder Licht hängt.
 *
 * Grafikzeit: über `EXT_disjoint_timer_query_webgl2`, falls der Browser es anbietet (genaue GPU-Millisekunden je
 * Bild, auch wenn die Bildrate an der Bildwiederholrate klebt). Sonst nur Bildabstand und CPU-Zeit.
 */
import { percentile } from './index';

export type BenchToggle = 'halfRes' | 'noPost' | 'noShadows' | 'noFigures' | 'noNature' | 'oneLight';

export interface BenchSceneDef {
  id: string;
  label: string;
  /** Außenbereich (Natur abschaltbar) */
  outdoor: boolean;
}

export const BENCH_SCENES: readonly BenchSceneDef[] = [
  { id: 'markt_tag', label: 'Markt, Mittag', outdoor: true },
  { id: 'markt_dreh', label: 'Markt, Rundblick (Kamera dreht)', outdoor: true },
  { id: 'markt_nacht', label: 'Markt, Nacht mit Gewitter', outdoor: true },
  { id: 'wolfsbau', label: 'Wolfsbau (Wald, Kreaturen)', outdoor: true },
  { id: 'taverne', label: 'Taverne abends', outdoor: false },
  { id: 'stollen', label: 'Silberstollen', outdoor: false },
];

export const BENCH_TOGGLES: readonly { id: BenchToggle; label: string; outdoorOnly?: boolean }[] = [
  { id: 'halfRes', label: 'halbe Auflösung' },
  { id: 'noPost', label: 'ohne Nachbearbeitung' },
  { id: 'noShadows', label: 'ohne Schatten' },
  { id: 'noFigures', label: 'ohne Figuren' },
  { id: 'noNature', label: 'ohne Natur', outdoorOnly: true },
  { id: 'oneLight', label: 'nur 1 Punktlicht' },
];

/** Szenen der Kostenaufteilung */
export const BENCH_SPLIT_SCENES: readonly string[] = ['markt_tag', 'taverne'];

export interface Measurement {
  frames: number;
  /** Bildabstand Median/P95 (ms) */
  msMed: number;
  msP95: number;
  fps: number;
  /** GPU-Zeit je Bild (Median, ms) – null ohne Zeitmessung der Grafikkarte */
  gpuMs: number | null;
  gpuP95: number | null;
  /** CPU-Zeit je Bild (Aktualisierung + Rendern, Median, ms) */
  cpuMs: number;
  /** davon Spiel-Aktualisierung bzw. Rendern (Szene durchlaufen, Befehle an die Grafik; Median, ms) */
  updateMs: number;
  renderMs: number;
  calls: number;
  triangles: number;
  /** Skalierung der dynamischen Auflösung am Ende der Messung (1 = voll) */
  scale?: number;
  /** Größenwechsel der Zeichenfläche während der Messung (dynamische Auflösung; jeder legt Renderziele neu an) */
  resizes?: number;
}

export interface SceneResult extends Measurement {
  id: string;
  label: string;
  /** Zeitaufteilung der CPU je Bild nach Spielteilen (ms), falls gemessen */
  parts?: { name: string; ms: number }[];
}

export interface SplitResult {
  scene: string;
  toggle: BenchToggle;
  label: string;
  msMed: number;
  gpuMs: number | null;
  /** Ersparnis gegenüber der vollen Szene (%; positiv = schneller) – nach GPU-Zeit, sonst Bildabstand */
  savePct: number;
}

export interface BenchReport {
  version: 1;
  date: string;
  gpu: string;
  vendor: string;
  browser: string;
  quality: string;
  autoQuality: string;
  /** Zeichenfläche (Pixel) */
  resolution: [number, number];
  pixelRatio: number;
  devicePixelRatio: number;
  gpuTimer: boolean;
  /** Hauptmenü bereit nach Seitenstart (ms), falls bekannt */
  menuReadyMs: number | null;
  /** Wegwerf-Spielstand betreten (ms) */
  startGameMs: number;
  /** übersetzte Shader-Programme nach allen Szenen (Ladezeit auf Windows/ANGLE wächst damit) */
  programs: number;
  /** Dauer der Ladeabschnitte bis zum Hauptmenü (ms; Bezeichnung = Ladeanzeige) */
  loadPhases?: { label: string; ms: number }[];
  scenes: SceneResult[];
  split: SplitResult[];
}

export interface BenchHost {
  /** Szene herstellen (Ort, Zeit, Wetter, Blickrichtung) */
  scene(id: string): Promise<void>;
  /** Kamera dreht sich langsam (Bewegung: Sichtprüfung, Schatten, Nachladen) */
  setMotion(on: boolean): void;
  toggle(t: BenchToggle, on: boolean): void;
  /** Messwerte zurücksetzen, `ms` warten, Zusammenfassung (`parts`: mit Zeitaufteilung nach Spielteilen) */
  measure(ms: number, parts?: boolean): Promise<Measurement & { parts?: { name: string; ms: number }[] }>;
  wait(ms: number): Promise<void>;
  progress?(text: string): void;
}

export interface BenchOptions {
  /** Messdauer je Szene (ms) */
  sampleMs?: number;
  /** Aufwärmen je Szene (ms) */
  warmMs?: number;
  /** Kostenaufteilung durchführen */
  split?: boolean;
  /** GPU-Zeitmessung nutzen (Standard ja) – aus: prüft, ob die Abfragen selbst Zeit kosten */
  gpuTimer?: boolean;
  /** Zeitaufteilung der CPU nach Spielteilen je Szene (Standard ja) */
  parts?: boolean;
  /** Qualitätsstufe nur für diesen Lauf (danach zurück zur Einstellung) */
  quality?: 'low' | 'medium' | 'high' | 'ultra';
  /**
   * Dynamische Auflösung eingeschaltet lassen (wie im Spiel; Standard aus = feste Auflösung). Der Bericht nennt dann
   * je Szene die erreichte Skalierung.
   */
  adaptive?: boolean;
  /** Bildratenbegrenzung für diesen Lauf (Standard 'off' = ungebremst messen; 'auto' wie im Spiel) */
  frameLimit?: 'auto' | '30' | '60' | 'off';
}

/** Szenen (und optional die Kostenaufteilung) abarbeiten */
export async function runBenchScenes(host: BenchHost, opts: BenchOptions = {}): Promise<{ scenes: SceneResult[]; split: SplitResult[] }> {
  const sampleMs = opts.sampleMs ?? 6000;
  const warmMs = opts.warmMs ?? 2500;
  const scenes: SceneResult[] = [];
  const split: SplitResult[] = [];
  let i = 0;
  for (const s of BENCH_SCENES) {
    i++;
    host.progress?.(`Leistungstest ${i}/${BENCH_SCENES.length}: ${s.label}`);
    await host.scene(s.id);
    host.setMotion(s.id === 'markt_dreh');
    await host.wait(warmMs);
    const m = await host.measure(sampleMs, opts.parts !== false);
    host.setMotion(false);
    scenes.push({ id: s.id, label: s.label, ...m });
  }
  if (opts.split) {
    for (const sid of BENCH_SPLIT_SCENES) {
      const def = BENCH_SCENES.find((s) => s.id === sid)!;
      const base = scenes.find((s) => s.id === sid)!;
      await host.scene(sid);
      for (const t of BENCH_TOGGLES) {
        if (t.outdoorOnly && !def.outdoor) continue;
        host.progress?.(`Kostenaufteilung: ${def.label} – ${t.label}`);
        host.toggle(t.id, true);
        await host.wait(Math.max(1500, warmMs * 0.8));
        const m = await host.measure(Math.max(3000, sampleMs * 0.6));
        host.toggle(t.id, false);
        split.push({ scene: sid, toggle: t.id, label: t.label, msMed: m.msMed, gpuMs: m.gpuMs, savePct: savePct(base, m) });
        await host.wait(800);
      }
    }
  }
  return { scenes, split };
}

/** Ersparnis in % (GPU-Zeit, wenn beide Messungen sie haben; sonst Bildabstand) */
export function savePct(base: Pick<Measurement, 'msMed' | 'gpuMs'>, m: Pick<Measurement, 'msMed' | 'gpuMs'>): number {
  const a = base.gpuMs ?? base.msMed;
  const b = base.gpuMs !== null && m.gpuMs !== null ? m.gpuMs : m.msMed;
  const ref = base.gpuMs !== null && m.gpuMs !== null ? a : base.msMed;
  return ref > 0 ? Math.round((1 - b / ref) * 1000) / 10 : 0;
}

/** Median/P95 einer Werteliste (ms, eine Nachkommastelle) */
export function msStats(values: number[]): { med: number; p95: number } | null {
  if (!values.length) return null;
  return { med: Math.round(percentile(values, 50) * 10) / 10, p95: Math.round(percentile(values, 95) * 10) / 10 };
}

/** Bericht als Text (Deutsch) – zum Kopieren und Weitergeben */
export function formatBenchReport(r: BenchReport): string {
  const L: string[] = [];
  L.push(`RollBerry World – Leistungstest (${r.date})`);
  L.push(`Grafik: ${r.gpu || 'unbekannt'}${r.vendor ? ` (${r.vendor})` : ''}`);
  L.push(`Browser: ${r.browser}`);
  L.push(`Qualität: ${r.quality} (${r.autoQuality})`);
  L.push(`Zeichenfläche: ${r.resolution[0]}×${r.resolution[1]} (Pixelverhältnis ${r.pixelRatio}, Gerät ${r.devicePixelRatio})`);
  L.push(`GPU-Zeitmessung: ${r.gpuTimer ? 'ja' : 'nein (nur Bildabstand)'}`);
  if (r.menuReadyMs !== null) L.push(`Hauptmenü bereit nach: ${(r.menuReadyMs / 1000).toFixed(1)} s`);
  L.push(`Spielstart: ${(r.startGameMs / 1000).toFixed(1)} s · Shader-Programme: ${r.programs}`);
  if (r.loadPhases?.length) L.push(`Laden: ${r.loadPhases.filter((p) => p.ms >= 50).map((p) => `${p.label} ${(p.ms / 1000).toFixed(1)} s`).join(' · ')}`);
  L.push('');
  L.push('Szene | Bilder/s | Bildabstand Median / P95 (ms) | GPU (ms) | CPU (ms: Aktualisierung + Rendern) | Drawcalls | Dreiecke');
  for (const s of r.scenes) {
    L.push(`${s.label} | ${s.fps} | ${s.msMed} / ${s.msP95} | ${s.gpuMs ?? '–'} | ${s.cpuMs} (${s.updateMs} + ${s.renderMs}) | ${s.calls} | ${Math.round(s.triangles / 1000)} k${s.scale !== undefined && s.scale < 1 ? ` | Auflösung ×${s.scale}` : ''}${s.resizes ? ` | Größenwechsel ${s.resizes}` : ''}`);
  }
  const withParts = r.scenes.filter((s) => s.parts?.length);
  if (withParts.length) {
    L.push('');
    L.push('CPU je Bild nach Spielteilen (ms, Mittelwert):');
    for (const s of withParts) L.push(`${s.label}: ${s.parts!.filter((p) => p.ms >= 0.1).map((p) => `${p.name} ${p.ms}`).join(' · ')}`);
  }
  if (r.split.length) {
    L.push('');
    L.push('Kostenaufteilung (Ersparnis gegenüber voller Szene):');
    for (const s of r.split) L.push(`${s.scene} – ${s.label}: ${s.savePct > 0 ? '−' : '+'}${Math.abs(s.savePct)} % (${s.gpuMs ?? s.msMed} ms)`);
  }
  L.push('');
  L.push(JSON.stringify(r));
  return L.join('\n');
}

/**
 * GPU-Zeitmessung über `EXT_disjoint_timer_query_webgl2` (nicht verschachtelt: ein Bereich je Bild).
 * Ergebnisse kommen einige Bilder später an (`poll` je Bild aufrufen).
 */
export class GpuTimer {
  readonly samples: number[] = [];
  private pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number },
  ) {}

  static create(gl: WebGLRenderingContext | WebGL2RenderingContext): GpuTimer | null {
    if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return null;
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    return ext ? new GpuTimer(gl, ext) : null;
  }

  begin(): void {
    if (this.active || this.pending.length > 6) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end(): void {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  poll(): void {
    const gl = this.gl;
    const disjoint = !!gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      this.pending.shift();
      gl.deleteQuery(q);
      if (!disjoint && this.samples.length < 4000) this.samples.push(ns / 1e6);
    }
  }

  reset(): void {
    this.samples.length = 0;
  }

  dispose(): void {
    for (const q of this.pending) this.gl.deleteQuery(q);
    this.pending = [];
    if (this.active) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this.gl.deleteQuery(this.active);
      this.active = null;
    }
  }
}
