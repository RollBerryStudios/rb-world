/**
 * Messwerkzeuge (Rolle P): Bildzeit-Statistik ohne Allokationen pro Bild.
 * Wird von dev/perf.ts genutzt und kann im Spiel für eine Leistungsanzeige verwendet werden.
 */

export interface FrameSample {
  /** gesamte CPU-Zeit des Bildes (update + render) in ms */
  frame: number;
  /** Spiel-/Welt-Aktualisierung in ms */
  update: number;
  /** renderer.render bzw. Nachbearbeitung in ms (inkl. Schatten) */
  render: number;
  /** Schatten-Durchgang in ms (0, wenn nicht neu gezeichnet) */
  shadow: number;
  /** scene.updateMatrixWorld in ms (Teil von render) */
  matrix: number;
  calls: number;
  triangles: number;
  shadowCalls: number;
}

const KEYS = ['frame', 'update', 'render', 'shadow', 'matrix', 'calls', 'triangles', 'shadowCalls'] as const;
type Key = (typeof KEYS)[number];

/** Sammelt Messwerte je Bild in vorab angelegten Puffern */
export class FrameStats {
  private data: Record<Key, Float64Array>;
  private n = 0;

  constructor(private capacity = 4096) {
    this.data = {} as Record<Key, Float64Array>;
    for (const k of KEYS) this.data[k] = new Float64Array(capacity);
  }

  push(s: FrameSample): void {
    if (this.n >= this.capacity) return;
    for (const k of KEYS) this.data[k][this.n] = s[k];
    this.n++;
  }

  get count(): number {
    return this.n;
  }

  values(k: Key): Float64Array {
    return this.data[k].subarray(0, this.n);
  }
}

export function percentile(values: ArrayLike<number>, p: number): number {
  const n = values.length;
  if (!n) return 0;
  const sorted = Float64Array.from(values).sort();
  const idx = Math.min(n - 1, Math.max(0, Math.round((p / 100) * (n - 1))));
  return sorted[idx];
}

function mean(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return values.length ? s / values.length : 0;
}

const r1 = (v: number) => Math.round(v * 100) / 100;

/** Median/P95 der Zeiten und Median/Max der renderer.info-Werte */
export function summarize(stats: FrameStats): {
  cpu: Record<string, number>;
  info: Record<string, number>;
} {
  const v = (k: Key) => stats.values(k);
  return {
    cpu: {
      frameMed: r1(percentile(v('frame'), 50)),
      frameP95: r1(percentile(v('frame'), 95)),
      frameMax: r1(percentile(v('frame'), 100)),
      updateMed: r1(percentile(v('update'), 50)),
      updateP95: r1(percentile(v('update'), 95)),
      renderMed: r1(percentile(v('render'), 50)),
      renderP95: r1(percentile(v('render'), 95)),
      shadowMean: r1(mean(v('shadow'))),
      shadowP95: r1(percentile(v('shadow'), 95)),
      matrixMed: r1(percentile(v('matrix'), 50)),
    },
    info: {
      callsMed: Math.round(percentile(v('calls'), 50)),
      callsMax: Math.round(percentile(v('calls'), 100)),
      trianglesMed: Math.round(percentile(v('triangles'), 50)),
      trianglesMax: Math.round(percentile(v('triangles'), 100)),
      shadowCallsMean: Math.round(mean(v('shadowCalls'))),
      shadowCallsMax: Math.round(percentile(v('shadowCalls'), 100)),
    },
  };
}

/**
 * Gleitende Bildzeit (für Anzeige/adaptive Auflösung): exponentiell geglättet, plus Fenster-Mittel.
 */
export class FrameTimer {
  /** geglättete Bildzeit in ms */
  smoothed = 16.7;
  private acc = 0;
  private frames = 0;
  /** Mittel des letzten abgeschlossenen Fensters in ms */
  windowMean = 16.7;
  /** true genau in dem Bild, in dem ein Fenster abgeschlossen wurde */
  windowDone = false;

  constructor(private windowSec = 1) {}

  tick(dtSec: number): void {
    const ms = dtSec * 1000;
    this.smoothed += (ms - this.smoothed) * 0.08;
    this.acc += dtSec;
    this.frames++;
    this.windowDone = false;
    if (this.acc >= this.windowSec) {
      this.windowMean = (this.acc * 1000) / this.frames;
      this.acc = 0;
      this.frames = 0;
      this.windowDone = true;
    }
  }
}

/**
 * Leichte Messsonde für die Spielschleife: Ringpuffer für Bildabstand, Update- und Renderzeit
 * (keine Allokation pro Bild). `summary()` liefert Median/P95 und die Renderer-Kennzahlen.
 */
export class PerfProbe {
  private interval: Float64Array;
  private update: Float64Array;
  private render: Float64Array;
  private n = 0;
  private i = 0;
  private last = 0;

  constructor(private readonly capacity = 600) {
    this.interval = new Float64Array(capacity);
    this.update = new Float64Array(capacity);
    this.render = new Float64Array(capacity);
  }

  add(now: number, updateMs: number, renderMs: number): void {
    const iv = this.last > 0 ? now - this.last : 0;
    this.last = now;
    if (iv <= 0) return;
    this.interval[this.i] = iv;
    this.update[this.i] = updateMs;
    this.render[this.i] = renderMs;
    this.i = (this.i + 1) % this.capacity;
    if (this.n < this.capacity) this.n++;
  }

  reset(): void {
    this.n = 0;
    this.i = 0;
    this.last = 0;
  }

  summary(renderer?: { info: { render: { calls: number; triangles: number }; programs?: unknown[] | null; memory: { geometries: number; textures: number } } }) {
    const n = this.n;
    const sub = (a: Float64Array) => a.subarray(0, n);
    const iv = sub(this.interval);
    const med = percentile(iv, 50);
    return {
      frames: n,
      fpsMedian: med > 0 ? Math.round((1000 / med) * 10) / 10 : 0,
      intervalMed: round1(med),
      intervalP95: round1(percentile(iv, 95)),
      updateMed: round2(percentile(sub(this.update), 50)),
      updateP95: round2(percentile(sub(this.update), 95)),
      renderMed: round2(percentile(sub(this.render), 50)),
      renderP95: round2(percentile(sub(this.render), 95)),
      calls: renderer?.info.render.calls ?? 0,
      triangles: renderer?.info.render.triangles ?? 0,
      programs: Array.isArray(renderer?.info.programs) ? renderer!.info.programs!.length : 0,
      geometries: renderer?.info.memory.geometries ?? 0,
      textures: renderer?.info.memory.textures ?? 0,
    };
  }
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;
