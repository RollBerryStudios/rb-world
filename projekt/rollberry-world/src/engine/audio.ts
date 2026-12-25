/**
 * Prozedurale WebAudio-Klangmaschine – keine Audiodateien, alles synthetisch.
 *
 * Busstruktur:  Quellen → (music | ambient | effects) → master → Limiter → Ausgang
 *               jeder Bus kann zusätzlich in einen gemeinsamen Hall (Convolver) senden.
 *
 * Nutzung: `init()` bei der ersten Nutzergeste aufrufen (idempotent). Alle anderen Methoden sind
 * vor `init()` gefahrlose No-ops. `update(dt)` jeden Frame (oder alle paar Frames) aufrufen;
 * zusätzlich läuft ein interner Takt (setInterval), damit Musik/Ambiente auch in Menüs weiterlaufen.
 */
import type { InteriorDef } from '../data/types';

export type SfxId =
  | 'ui_click' | 'ui_open' | 'ui_close' | 'ui_error' | 'coin' | 'pickup' | 'equip' | 'drink' | 'eat'
  | 'door_open' | 'door_close' | 'door_locked' | 'chest_open' | 'chest_close' | 'page' | 'quest_start' | 'quest_update'
  | 'quest_complete' | 'heal' | 'sleep' | 'rune' | 'rune_fail' | 'seal_open' | 'curse' | 'cut' | 'splash' | 'jump' | 'land'
  | 'discover' | 'bell' | 'faint' | 'save';

export type Surface = 'grass' | 'stone' | 'wood' | 'dirt' | 'water' | 'sand';

export interface AmbienceState {
  /** null = draußen */
  interior: InteriorDef['ambient'] | null;
  nightFactor: number;
  river: number;
  forest: number;
  village: number;
  fire: number;
  forge: number;
}

export type MusicMood = 'menu' | 'village' | 'night' | 'tavern' | 'temple' | 'forest' | 'ruin' | 'crypt' | 'none';

/** Alle SFX-Kennungen (z. B. für Test-Harness). */
export const SFX_IDS: readonly SfxId[] = [
  'ui_click', 'ui_open', 'ui_close', 'ui_error', 'coin', 'pickup', 'equip', 'drink', 'eat',
  'door_open', 'door_close', 'door_locked', 'chest_open', 'chest_close', 'page', 'quest_start', 'quest_update',
  'quest_complete', 'heal', 'sleep', 'rune', 'rune_fail', 'seal_open', 'curse', 'cut', 'splash', 'jump', 'land',
  'discover', 'bell', 'faint', 'save',
];
export const SURFACES: readonly Surface[] = ['grass', 'stone', 'wood', 'dirt', 'water', 'sand'];
export const MUSIC_MOODS: readonly MusicMood[] = ['menu', 'village', 'night', 'tavern', 'temple', 'forest', 'ruin', 'crypt', 'none'];

// ───────────────────────────── Hilfsfunktionen ─────────────────────────────

const EPS = 0.0001;

function fin(v: number, d = 0): number {
  return Number.isFinite(v) ? v : d;
}
function clamp(v: number, a: number, b: number): number {
  v = fin(v, a);
  return v < a ? a : v > b ? b : v;
}
function clamp01(v: number): number {
  return clamp(v, 0, 1);
}
function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}
function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length) % arr.length];
}
function mtof(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}
/** Kleine zufällige Tonhöhenabweichung (±cents/100 Halbtöne) */
function vary(cents = 30): number {
  return Math.pow(2, rand(-cents, cents) / 1200);
}

type BusName = 'fx' | 'amb' | 'music';

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  /** Ziel-Frequenz am Ende von `glide` (Standard: dur) */
  freqEnd?: number;
  glide?: number;
  detune?: number;
  /** Vibrato: Tiefe in Cent und Rate in Hz */
  vib?: [number, number];
  /** optionaler Tiefpass */
  lp?: number;
  dest: AudioNode;
}

/** Ton einer Tonfolge (Core.toneSeq) */
interface SeqNote {
  t: number;
  f: number;
  dur: number;
  fEnd?: number;
  /** Dauer des Gleitens zu fEnd (Standard: dur) */
  glide?: number;
  /** Spitzenpegel (Standard: Optionen der Folge) */
  gain?: number;
}

interface NoiseOpts {
  color?: 'white' | 'brown';
  filter?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
  gain?: number;
  attack?: number;
  /** zufällige Amplitudensprünge pro Sekunde (Rascheln, Knistern, Kratzen) */
  grain?: number;
  dest: AudioNode;
}

/**
 * Kern: AudioContext, Busse, Rauschpuffer, Hall und Syntheseprimitive.
 */
class Core {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly buses: Record<BusName, GainNode>;
  readonly sends: Record<BusName, GainNode>;
  readonly reverbIn: GainNode;
  readonly white: AudioBuffer;
  readonly brown: AudioBuffer;
  private plucks = new Map<string, { buf: AudioBuffer; rate: number }>();
  /** Vorrat fester Stereo-Panner je (dauerhaftem) Ziel – siehe pannerTo */
  private panners = new WeakMap<AudioNode, StereoPannerNode[]>();

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 8;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    limiter.connect(out).connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(limiter);

    // Hall
    const conv = ctx.createConvolver();
    conv.buffer = this.makeImpulse(2.8);
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 1;
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.55;
    this.reverbIn.connect(conv).connect(verbOut).connect(this.master);

    const mk = (v: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    this.buses = { fx: mk(0.8), amb: mk(0.7), music: mk(0.55) };
    this.sends = { fx: mk(0.8), amb: mk(0.7), music: mk(0.55) };
    for (const k of ['fx', 'amb', 'music'] as BusName[]) {
      this.buses[k].connect(this.master);
      this.sends[k].connect(this.reverbIn);
    }

    // Rauschpuffer
    const sr = ctx.sampleRate;
    this.white = ctx.createBuffer(1, Math.floor(sr * 2.5), sr);
    const w = this.white.getChannelData(0);
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, Math.floor(sr * 4), sr);
    const b = this.brown.getChannelData(0);
    let last = 0;
    let peak = 0;
    for (let i = 0; i < b.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      b[i] = last;
      peak = Math.max(peak, Math.abs(last));
    }
    const norm = peak > 0 ? 0.9 / peak : 1;
    for (let i = 0; i < b.length; i++) b[i] *= norm;
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  private makeImpulse(sec: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * sec);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      const pre = Math.floor(sr * 0.012);
      for (let i = pre; i < len; i++) {
        const x = (i - pre) / (len - pre);
        // Schweif wird mit der Zeit dunkler
        const k = 0.9 - 0.75 * x;
        lp = lp + k * (Math.random() * 2 - 1 - lp);
        d[i] = lp * Math.pow(1 - x, 2.4) * 0.6;
      }
    }
    return buf;
  }

  /** Eingangsknoten auf einen Bus mit optionalem Hallanteil. */
  route(bus: BusName, wet = 0, pan = 0): AudioNode {
    const g = this.ctx.createGain();
    let head: AudioNode = g;
    if (pan !== 0) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      head = p;
    }
    head.connect(this.buses[bus]);
    if (wet > 0) {
      const s = this.ctx.createGain();
      s.gain.value = clamp(wet, 0, 2);
      head.connect(s).connect(this.sends[bus]);
    }
    return g;
  }

  /**
   * Stereo-Panner aus einem Vorrat: je Ziel 11 feste Stellungen (−1 … 1 in Schritten von 0,2), einmal angelegt und
   * wiederverwendet – statt eines neuen Knotens je Vogelruf, Regentropfen oder Gesprächsfetzen. Nur für dauerhafte
   * Ziele (Busse, Ambiente-Ausgänge) verwenden.
   */
  pannerTo(dest: AudioNode, pan: number): AudioNode {
    const idx = Math.round((clamp(fin(pan, 0), -1, 1) + 1) * 5);
    let arr = this.panners.get(dest);
    if (!arr) {
      arr = [];
      this.panners.set(dest, arr);
    }
    let p = arr[idx];
    if (!p) {
      p = this.ctx.createStereoPanner();
      p.pan.value = idx / 5 - 1;
      p.connect(dest);
      arr[idx] = p;
    }
    return p;
  }

  /** Hüllkurve: 0 → peak (attack) → exponentielles Ausklingen bis t+dur. */
  env(p: AudioParam, t: number, attack: number, peak: number, dur: number): void {
    attack = Math.max(0.001, fin(attack, 0.005));
    dur = Math.max(attack + 0.005, fin(dur, 0.1));
    peak = Math.max(0, fin(peak, 0));
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + attack);
    p.setTargetAtTime(0, t + attack, Math.max(0.002, (dur - attack) / 5));
  }

  tone(t: number, freq: number, dur: number, o: ToneOpts): void {
    const ctx = this.ctx;
    freq = clamp(freq, 10, 18000);
    const os = ctx.createOscillator();
    os.type = o.type ?? 'sine';
    os.frequency.setValueAtTime(freq, t);
    if (o.freqEnd !== undefined) {
      os.frequency.exponentialRampToValueAtTime(clamp(o.freqEnd, 10, 18000), t + Math.max(0.005, o.glide ?? dur));
    }
    if (o.detune) os.detune.value = fin(o.detune);
    if (o.vib) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = clamp(o.vib[1], 0.1, 40);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(clamp(o.vib[0], 0, 200), t + Math.min(0.35, dur * 0.5));
      lfo.connect(lg).connect(os.detune);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    const g = ctx.createGain();
    this.env(g.gain, t, o.attack ?? 0.005, o.gain ?? 0.2, dur);
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = clamp(o.lp, 40, 18000);
      os.connect(f).connect(g);
    } else os.connect(g);
    g.connect(o.dest);
    os.start(t);
    os.stop(t + dur + 0.05);
  }

  /**
   * Folge zeitlich NICHT überlappender Töne über einen Oszillator und eine Hüllkurve (statt 2–4 Knoten je Ton):
   * gleicher Klang wie einzelne tone()-Aufrufe, aber nur 2 (mit Vibrato 4) Knoten je Folge.
   * Die Töne müssen nach Zeit sortiert sein und jeder muss enden (inkl. Gleiten), bevor der nächste beginnt.
   */
  toneSeq(notes: readonly SeqNote[], o: Omit<ToneOpts, 'freqEnd' | 'glide' | 'lp'>): void {
    if (!notes.length) return;
    const ctx = this.ctx;
    const t0 = notes[0].t;
    const os = ctx.createOscillator();
    os.type = o.type ?? 'sine';
    if (o.detune) os.detune.value = fin(o.detune);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    let lfo: OscillatorNode | null = null;
    let lg: GainNode | null = null;
    if (o.vib) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = clamp(o.vib[1], 0.1, 40);
      lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t0);
      lfo.connect(lg).connect(os.detune);
    }
    let end = t0;
    for (const n of notes) {
      os.frequency.setValueAtTime(clamp(n.f, 10, 18000), n.t);
      if (n.fEnd !== undefined) os.frequency.exponentialRampToValueAtTime(clamp(n.fEnd, 10, 18000), n.t + Math.max(0.005, n.glide ?? n.dur));
      this.env(g.gain, n.t, o.attack ?? 0.005, n.gain ?? o.gain ?? 0.2, n.dur);
      if (lg && o.vib) {
        lg.gain.setValueAtTime(0, n.t);
        lg.gain.linearRampToValueAtTime(clamp(o.vib[0], 0, 200), n.t + Math.min(0.35, n.dur * 0.5));
      }
      end = Math.max(end, n.t + n.dur + 0.05);
    }
    os.connect(g).connect(o.dest);
    os.start(t0);
    os.stop(end);
    if (lfo) {
      lfo.start(t0);
      lfo.stop(end);
    }
  }

  noise(t: number, dur: number, o: NoiseOpts): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    const buf = o.color === 'brown' ? this.brown : this.white;
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.filter ?? 'bandpass';
    const f0 = clamp(o.freq ?? 1000, 20, 18000);
    f.frequency.setValueAtTime(f0, t);
    if (o.freqEnd !== undefined) f.frequency.exponentialRampToValueAtTime(clamp(o.freqEnd, 20, 18000), t + Math.max(0.01, dur));
    f.Q.value = clamp(o.q ?? 1, 0.0001, 30);
    const g = ctx.createGain();
    const peak = o.gain ?? 0.2;
    const attack = Math.max(0.001, o.attack ?? 0.005);
    if (o.grain) {
      // körnige, zufällige Amplitudenstufen
      const steps = Math.max(2, Math.floor(dur * o.grain));
      g.gain.setValueAtTime(0, t);
      for (let i = 0; i < steps; i++) {
        const x = i / steps;
        const shape = Math.min(1, (x * dur) / attack) * Math.pow(1 - x, 1.2);
        const v = Math.random() < 0.35 ? rand(0.6, 1) : rand(0, 0.35);
        g.gain.setValueAtTime(Math.max(0, peak * shape * v), t + x * dur);
      }
      g.gain.setValueAtTime(0, t + dur);
    } else this.env(g.gain, t, attack, peak, dur);
    src.connect(f).connect(g).connect(o.dest);
    src.start(t, rand(0, buf.duration - 0.05));
    src.stop(t + dur + 0.05);
  }

  /** Karplus-Strong-Zupfton (Laute/Harfe). bright 0..1, decay in s. */
  pluck(t: number, freq: number, gain: number, dest: AudioNode, bright = 0.5, decay = 1.6): void {
    freq = clamp(freq, 30, 4000);
    const { buf, rate } = this.pluckBuf(freq, bright, decay);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(rate, 0.25, 4);
    const g = this.ctx.createGain();
    g.gain.value = Math.max(0, fin(gain));
    src.connect(g).connect(dest);
    src.start(t);
  }

  private pluckBuf(freq: number, bright: number, decay: number): { buf: AudioBuffer; rate: number } {
    const sr = 24000;
    const n = Math.max(4, Math.round(sr / freq));
    const b = Math.round(clamp(bright, 0.05, 1) * 10) / 10;
    const dec = Math.round(clamp(decay, 0.2, 4) * 5) / 5;
    const key = `${n}|${b}|${dec}`;
    let e = this.plucks.get(key);
    if (e) {
      // LRU statt FIFO: oft gespielte Töne bleiben im Vorrat (das Berechnen eines Puffers kostet ~30 000 Samples)
      this.plucks.delete(key);
      this.plucks.set(key, e);
    } else {
      const len = Math.floor(sr * dec);
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      let lp = 0;
      let mean = 0;
      for (let i = 0; i < n; i++) {
        lp += b * (Math.random() * 2 - 1 - lp);
        d[i] = lp;
        mean += lp;
      }
      mean /= n;
      let mx = 0;
      for (let i = 0; i < n; i++) {
        d[i] -= mean;
        mx = Math.max(mx, Math.abs(d[i]));
      }
      const nrm = mx > 0 ? 0.8 / mx : 0;
      for (let i = 0; i < n; i++) d[i] *= nrm;
      const periods = dec * (sr / n);
      const s = Math.pow(0.001, 1 / Math.max(1, periods));
      // Mittelung zweier Nachbarn → effektive Periode n − 0.5
      for (let i = n; i < len; i++) d[i] = s * 0.5 * (d[i - n] + d[i - n + 1]);
      const fade = Math.floor(len * 0.08);
      for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
      e = { buf, rate: (freq * (n - 0.5)) / sr };
      this.plucks.set(key, e);
      if (this.plucks.size > 64) {
        const first = this.plucks.keys().next().value;
        if (first !== undefined) this.plucks.delete(first);
      }
    }
    return { buf: e.buf, rate: (freq * (n - 0.5)) / sr };
  }

  /** Glocken-/Metallklang aus unharmonischen Teiltönen. */
  bell(t: number, freq: number, dur: number, gain: number, dest: AudioNode, partials: readonly [number, number, number][]): void {
    for (const [ratio, amp, dk] of partials) {
      const f = freq * ratio;
      if (f > 16000) continue;
      this.tone(t, f, dur * dk, { gain: gain * amp, attack: 0.002, dest });
    }
  }
}

const BELL_PARTIALS: readonly [number, number, number][] = [
  [0.5, 0.5, 1], [1, 0.8, 0.8], [1.19, 0.45, 0.6], [1.5, 0.25, 0.5], [2, 0.4, 0.45], [2.52, 0.18, 0.3], [3.0, 0.12, 0.25], [4.08, 0.08, 0.2],
];
const COIN_PARTIALS: readonly [number, number, number][] = [
  [1, 0.6, 1], [2.32, 0.4, 0.7], [4.25, 0.3, 0.5], [6.63, 0.15, 0.35],
];
const CHIME_PARTIALS: readonly [number, number, number][] = [
  [1, 0.7, 1], [2.0, 0.25, 0.6], [3.01, 0.18, 0.45], [4.2, 0.08, 0.3],
];

// ───────────────────────────── Effekte ─────────────────────────────

/** Holzknarzen (Tür/Truhe): Reibimpulse mit gleitender Rate durch Resonanzfilter. */
function creak(c: Core, t: number, dur: number, f0: number, f1: number, gain: number, dest: AudioNode): void {
  const ctx = c.ctx;
  const os = ctx.createOscillator();
  os.type = 'sawtooth';
  os.frequency.setValueAtTime(f0, t);
  const steps = 7;
  for (let i = 1; i <= steps; i++) {
    const x = i / steps;
    os.frequency.linearRampToValueAtTime(clamp(f0 + (f1 - f0) * x + rand(-12, 12), 20, 400), t + dur * x);
  }
  const bp1 = ctx.createBiquadFilter();
  bp1.type = 'bandpass';
  bp1.frequency.value = rand(650, 800);
  bp1.Q.value = 5;
  const bp2 = ctx.createBiquadFilter();
  bp2.type = 'bandpass';
  bp2.frequency.value = rand(1300, 1600);
  bp2.Q.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.06);
  // unruhige Reibung
  for (let i = 1; i < 10; i++) g.gain.setValueAtTime(gain * rand(0.45, 1), t + 0.06 + (dur * 0.8 * i) / 10);
  g.gain.linearRampToValueAtTime(0, t + dur);
  os.connect(bp1).connect(g);
  os.connect(bp2).connect(g);
  g.connect(dest);
  os.start(t);
  os.stop(t + dur + 0.05);
}

/** Dumpfer Schlag (Holz, Boden). */
function thud(c: Core, t: number, f: number, gain: number, dest: AudioNode, dur = 0.25): void {
  c.tone(t, f, dur, { freqEnd: f * 0.55, glide: dur * 0.6, gain, attack: 0.003, dest });
  c.noise(t, dur * 0.4, { color: 'brown', filter: 'lowpass', freq: 600, gain: gain * 0.9, attack: 0.002, dest });
}

function knock(c: Core, t: number, gain: number, dest: AudioNode): void {
  c.tone(t, rand(190, 230), 0.09, { type: 'triangle', freqEnd: 150, gain, attack: 0.002, dest });
  c.noise(t, 0.03, { filter: 'bandpass', freq: 900, q: 2, gain: gain * 0.6, attack: 0.001, dest });
}

function clink(c: Core, t: number, f: number, gain: number, dest: AudioNode, dur = 0.25): void {
  c.bell(t, f, dur, gain, dest, COIN_PARTIALS);
}

function whoosh(c: Core, t: number, dur: number, f0: number, f1: number, gain: number, dest: AudioNode): void {
  c.noise(t, dur, { filter: 'bandpass', freq: f0, freqEnd: f1, q: 1.2, gain, attack: dur * 0.45, dest });
}

/** Spielt einen Effekt zum Zeitpunkt t. p = Tonhöhenfaktor. */
function playSfx(c: Core, id: SfxId, t: number, v: number, p: number): void {
  const dry = (wet = 0): AudioNode => c.route('fx', wet);
  switch (id) {
    case 'ui_click': {
      const d = dry();
      c.tone(t, 1050 * p, 0.05, { type: 'triangle', freqEnd: 820 * p, gain: 0.16 * v, attack: 0.002, dest: d });
      c.noise(t, 0.02, { filter: 'highpass', freq: 3000, gain: 0.05 * v, attack: 0.001, dest: d });
      break;
    }
    case 'ui_open': {
      const d = dry(0.25);
      whoosh(c, t, 0.18, 900, 2600, 0.05 * v, d);
      c.pluck(t + 0.02, mtof(74) * p, 0.22 * v, d, 0.6, 0.8);
      c.pluck(t + 0.09, mtof(81) * p, 0.18 * v, d, 0.6, 0.9);
      break;
    }
    case 'ui_close': {
      const d = dry(0.2);
      whoosh(c, t, 0.16, 2400, 800, 0.045 * v, d);
      c.pluck(t + 0.02, mtof(81) * p, 0.18 * v, d, 0.5, 0.7);
      c.pluck(t + 0.09, mtof(74) * p, 0.2 * v, d, 0.5, 0.8);
      break;
    }
    case 'ui_error': {
      const d = dry();
      c.tone(t, 220 * p, 0.12, { type: 'triangle', gain: 0.2 * v, lp: 1200, dest: d });
      c.tone(t + 0.13, 185 * p, 0.18, { type: 'triangle', gain: 0.2 * v, lp: 1000, dest: d });
      break;
    }
    case 'coin': {
      const d = dry(0.15);
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const tt = t + i * rand(0.035, 0.075) + (i === 0 ? 0 : rand(0, 0.02));
        clink(c, tt, rand(2100, 3000) * p, 0.09 * v * (1 - i * 0.12), d, rand(0.18, 0.35));
      }
      break;
    }
    case 'pickup': {
      const d = dry(0.2);
      whoosh(c, t, 0.14, 700, 1800, 0.06 * v, d);
      c.pluck(t + 0.03, mtof(76) * p, 0.2 * v, d, 0.55, 0.7);
      c.pluck(t + 0.1, mtof(83) * p, 0.16 * v, d, 0.55, 0.8);
      break;
    }
    case 'equip': {
      const d = dry(0.1);
      c.noise(t, 0.28, { filter: 'bandpass', freq: 2600 * p, q: 0.9, gain: 0.14 * v, grain: 70, attack: 0.03, dest: d });
      c.noise(t + 0.12, 0.2, { filter: 'bandpass', freq: 1800 * p, q: 0.9, gain: 0.1 * v, grain: 60, attack: 0.02, dest: d });
      clink(c, t + 0.22, rand(1500, 1900) * p, 0.06 * v, d, 0.2);
      break;
    }
    case 'drink': {
      const d = dry();
      for (let i = 0; i < 3; i++) {
        const tt = t + i * rand(0.3, 0.38);
        c.tone(tt, rand(320, 380) * p, 0.12, { freqEnd: 160 * p, glide: 0.1, gain: 0.22 * v, attack: 0.01, lp: 900, dest: d });
        c.noise(tt + 0.02, 0.09, { filter: 'lowpass', freq: 700, gain: 0.1 * v, attack: 0.01, dest: d });
      }
      break;
    }
    case 'eat': {
      const d = dry();
      for (let i = 0; i < 3; i++) {
        const tt = t + i * rand(0.17, 0.24);
        c.noise(tt, rand(0.07, 0.11), { filter: 'bandpass', freq: rand(1600, 2600) * p, q: 1.2, gain: 0.22 * v, grain: 260, attack: 0.002, dest: d });
        c.noise(tt, 0.05, { color: 'brown', filter: 'lowpass', freq: 400, gain: 0.15 * v, attack: 0.002, dest: d });
      }
      break;
    }
    case 'door_open': {
      const d = dry(0.2);
      clink(c, t, 1400 * p, 0.05 * v, d, 0.12);
      knock(c, t + 0.02, 0.1 * v, d);
      creak(c, t + 0.1, 0.75, 55 * p, 95 * p, 0.13 * v, d);
      break;
    }
    case 'door_close': {
      const d = dry(0.25);
      creak(c, t, 0.3, 90 * p, 70 * p, 0.05 * v, d);
      thud(c, t + 0.28, 85 * p, 0.3 * v, d, 0.3);
      clink(c, t + 0.36, 1300 * p, 0.05 * v, d, 0.12);
      break;
    }
    case 'door_locked': {
      const d = dry(0.1);
      for (let i = 0; i < 4; i++) {
        const tt = t + i * rand(0.07, 0.1);
        c.noise(tt, 0.03, { filter: 'bandpass', freq: rand(2000, 3200), q: 3, gain: 0.12 * v, attack: 0.001, dest: d });
        if (i % 2 === 0) knock(c, tt, 0.12 * v, d);
        else clink(c, tt, rand(900, 1200) * p, 0.04 * v, d, 0.1);
      }
      break;
    }
    case 'chest_open': {
      const d = dry(0.15);
      clink(c, t, 1600 * p, 0.05 * v, d, 0.1);
      creak(c, t + 0.05, 0.5, 80 * p, 130 * p, 0.12 * v, d);
      knock(c, t + 0.55, 0.1 * v, d);
      break;
    }
    case 'chest_close': {
      const d = dry(0.15);
      thud(c, t, 110 * p, 0.3 * v, d, 0.22);
      knock(c, t, 0.12 * v, d);
      clink(c, t + 0.1, 1700 * p, 0.05 * v, d, 0.12);
      break;
    }
    case 'page': {
      const d = dry(0.1);
      c.noise(t, 0.22, { filter: 'highpass', freq: 2500 * p, gain: 0.12 * v, grain: 90, attack: 0.04, dest: d });
      c.noise(t + 0.12, 0.25, { filter: 'bandpass', freq: 4200 * p, q: 0.8, gain: 0.09 * v, attack: 0.08, dest: d });
      break;
    }
    case 'quest_start': {
      const d = dry(0.45);
      const notes = [50, 57, 62, 66];
      notes.forEach((m, i) => c.pluck(t + i * 0.11, mtof(m) * p, 0.24 * v, d, 0.55, 2));
      c.tone(t + 0.35, mtof(74) * p, 1.2, { gain: 0.07 * v, attack: 0.15, vib: [12, 5], dest: d });
      c.tone(t, mtof(38) * p, 1.6, { type: 'triangle', gain: 0.08 * v, attack: 0.2, lp: 600, dest: d });
      break;
    }
    case 'quest_update': {
      const d = dry(0.5);
      c.bell(t, mtof(88) * p, 1.4, 0.1 * v, d, CHIME_PARTIALS);
      c.bell(t + 0.16, mtof(83) * p, 1.6, 0.1 * v, d, CHIME_PARTIALS);
      break;
    }
    case 'quest_complete': {
      const d = dry(0.45);
      [62, 66, 69].forEach((m, i) => c.pluck(t + i * 0.12, mtof(m) * p, 0.26 * v, d, 0.6, 1.4));
      const s = t + 0.42;
      [50, 57, 62, 66, 69, 74].forEach((m, i) => c.pluck(s + i * 0.025, mtof(m) * p, 0.2 * v, d, 0.6, 2.4));
      c.tone(s, mtof(74) * p, 1.3, { gain: 0.06 * v, attack: 0.08, vib: [14, 5.5], dest: d });
      c.tone(s, mtof(38) * p, 1.8, { type: 'triangle', gain: 0.1 * v, attack: 0.05, lp: 500, dest: d });
      break;
    }
    case 'heal': {
      const d = dry(0.8);
      [76, 79, 83, 88, 91, 95].forEach((m, i) => c.tone(t + i * 0.07, mtof(m) * p, 1.1, { gain: 0.045 * v, attack: 0.04, vib: [20, 7], dest: d }));
      c.noise(t, 1.0, { filter: 'highpass', freq: 6000, gain: 0.03 * v, attack: 0.3, dest: d });
      break;
    }
    case 'sleep': {
      const d = dry(0.6);
      [48, 55, 60, 64, 67, 72].forEach((m, i) => c.pluck(t + i * 0.22, mtof(m) * p, 0.16 * v, d, 0.35, 2.6));
      [60, 64, 67].forEach((m) => c.tone(t + 0.1, mtof(m) * p, 2.8, { type: 'triangle', gain: 0.035 * v, attack: 0.8, lp: 900, dest: d }));
      break;
    }
    case 'rune': {
      const d = dry(0.9);
      c.tone(t, 330 * p, 1.6, { gain: 0.1 * v, attack: 0.25, vib: [8, 3], dest: d });
      c.tone(t, 333 * p, 1.6, { gain: 0.08 * v, attack: 0.3, dest: d });
      c.tone(t + 0.05, 495 * p, 1.4, { type: 'triangle', gain: 0.04 * v, attack: 0.4, lp: 1500, dest: d });
      c.bell(t + 0.3, 1320 * p, 1.2, 0.03 * v, d, CHIME_PARTIALS);
      break;
    }
    case 'rune_fail': {
      const d = dry(0.3);
      thud(c, t, 70 * p, 0.25 * v, d, 0.35);
      c.tone(t + 0.04, 164.8 * p, 0.7, { type: 'triangle', gain: 0.09 * v, lp: 700, dest: d });
      c.tone(t + 0.04, 174.6 * p, 0.7, { type: 'triangle', gain: 0.09 * v, lp: 700, dest: d });
      c.tone(t + 0.04, 233 * p, 0.6, { type: 'triangle', gain: 0.05 * v, lp: 700, dest: d });
      break;
    }
    case 'seal_open': {
      const d = dry(0.7);
      c.noise(t, 2.2, { color: 'brown', filter: 'bandpass', freq: 260, freqEnd: 420, q: 1.5, gain: 0.5 * v, grain: 22, attack: 0.2, dest: d });
      c.noise(t, 2.0, { filter: 'bandpass', freq: 900, q: 2, gain: 0.04 * v, grain: 30, attack: 0.3, dest: d });
      choir(c, t + 0.6, [57, 64, 69, 73].map((m) => mtof(m) * p), 3.2, 0.06 * v, d);
      break;
    }
    case 'curse': {
      const d = dry(0.6);
      const ctx = c.ctx;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 4;
      f.frequency.setValueAtTime(180, t);
      f.frequency.exponentialRampToValueAtTime(900, t + 1.1);
      f.frequency.exponentialRampToValueAtTime(150, t + 2.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.11 * v, t + 1.0);
      g.gain.linearRampToValueAtTime(0, t + 2.5);
      f.connect(g).connect(d);
      for (const fr of [55, 58.3, 82.4]) {
        const os = ctx.createOscillator();
        os.type = 'sawtooth';
        os.frequency.value = fr * p;
        os.connect(f);
        os.start(t);
        os.stop(t + 2.6);
      }
      c.noise(t + 0.3, 1.8, { filter: 'bandpass', freq: 1800, freqEnd: 900, q: 3, gain: 0.04 * v, grain: 14, attack: 0.6, dest: d });
      break;
    }
    case 'cut': {
      const d = dry(0.1);
      whoosh(c, t, 0.16, 700, 3200, 0.16 * v, d);
      c.noise(t + 0.13, 0.04, { filter: 'highpass', freq: 1800, gain: 0.22 * v, attack: 0.001, dest: d });
      c.tone(t + 0.13, 420 * p, 0.06, { type: 'triangle', freqEnd: 260, gain: 0.12 * v, attack: 0.001, dest: d });
      break;
    }
    case 'splash': {
      const d = dry(0.2);
      c.noise(t, 0.55, { filter: 'lowpass', freq: 5000, freqEnd: 700, q: 0.7, gain: 0.28 * v, attack: 0.005, dest: d });
      for (let i = 0; i < 5; i++) c.tone(t + rand(0.08, 0.45), rand(500, 900) * p, 0.06, { freqEnd: rand(1100, 1700) * p, gain: 0.05 * v, attack: 0.004, dest: d });
      break;
    }
    case 'jump': {
      const d = dry();
      whoosh(c, t, 0.17, 500, 1300, 0.2 * v, d);
      c.noise(t, 0.06, { color: 'brown', filter: 'lowpass', freq: 500, gain: 0.12 * v, attack: 0.002, dest: d });
      break;
    }
    case 'land': {
      const d = dry();
      thud(c, t, 95 * p, 0.3 * v, d, 0.16);
      c.noise(t, 0.08, { filter: 'lowpass', freq: 1500, gain: 0.1 * v, attack: 0.001, dest: d });
      break;
    }
    case 'discover': {
      const d = dry(0.7);
      [62, 64, 66, 68, 69, 73, 74, 78].forEach((m, i) => c.pluck(t + i * 0.085, mtof(m) * p, 0.17 * v, d, 0.6, 2.2));
      c.tone(t + 0.6, mtof(86) * p, 1.6, { gain: 0.035 * v, attack: 0.3, vib: [18, 6], dest: d });
      [50, 57, 66].forEach((m) => c.tone(t, mtof(m) * p, 2.2, { type: 'triangle', gain: 0.03 * v, attack: 0.5, lp: 1200, dest: d }));
      break;
    }
    case 'bell': {
      const d = dry(0.9);
      c.bell(t, 196 * p, 5.5, 0.12 * v, d, BELL_PARTIALS);
      c.noise(t, 0.04, { filter: 'bandpass', freq: 1200, q: 2, gain: 0.05 * v, attack: 0.001, dest: d });
      break;
    }
    case 'faint': {
      const d = dry(0.4);
      c.tone(t, 620 * p, 1.4, { type: 'triangle', freqEnd: 140 * p, gain: 0.1 * v, attack: 0.05, vib: [60, 4], lp: 1400, dest: d });
      c.tone(t, 310 * p, 1.4, { freqEnd: 80 * p, gain: 0.08 * v, attack: 0.05, dest: d });
      thud(c, t + 1.3, 70, 0.3 * v, d, 0.3);
      break;
    }
    case 'save': {
      const d = dry(0.1);
      for (let i = 0; i < 3; i++) {
        c.noise(t + i * 0.2 + rand(0, 0.04), rand(0.12, 0.2), { filter: 'bandpass', freq: rand(3200, 4800) * p, q: 2, gain: 0.1 * v, grain: 160, attack: 0.01, dest: d });
      }
      c.pluck(t + 0.7, mtof(79) * p, 0.1 * v, d, 0.5, 0.8);
      break;
    }
    default: {
      const never: never = id;
      void never;
    }
  }
}

/** Chor-artige Fläche: verstimmte Sägezähne durch Vokal-Formanten. */
function choir(c: Core, t: number, freqs: number[], dur: number, gain: number, dest: AudioNode, attack = 0.9): void {
  const ctx = c.ctx;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.setValueAtTime(gain, t + Math.max(attack, dur - attack * 1.2));
  g.gain.linearRampToValueAtTime(0, t + dur);
  const f1 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f1.frequency.value = 700;
  f1.Q.value = 3;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'bandpass';
  f2.frequency.value = 1150;
  f2.Q.value = 4;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1600;
  const mix = ctx.createGain();
  mix.gain.value = 1;
  mix.connect(f1).connect(g);
  mix.connect(f2).connect(g);
  mix.connect(lp).connect(g);
  g.connect(dest);
  for (const f of freqs) {
    for (const det of [-9, 8]) {
      const os = ctx.createOscillator();
      os.type = 'sawtooth';
      os.frequency.value = clamp(f, 20, 8000);
      os.detune.value = det + rand(-3, 3);
      const og = ctx.createGain();
      og.gain.value = 0.25;
      os.connect(og).connect(mix);
      os.start(t);
      os.stop(t + dur + 0.05);
    }
  }
}

// ───────────────────────────── Schritte & Stimmen ─────────────────────────────

function playFootstep(c: Core, surface: Surface, running: boolean, t: number, v: number): void {
  const d = c.route('fx', surface === 'wood' || surface === 'stone' ? 0.06 : 0, rand(-0.08, 0.08));
  const r = running ? 1.35 : 1;
  const len = running ? 0.8 : 1;
  const g = 0.5 * v * r;
  switch (surface) {
    case 'grass':
      c.noise(t, 0.11 * len, { filter: 'lowpass', freq: rand(1300, 1900) * r, q: 0.6, gain: 0.45 * g, grain: 140, attack: 0.012, dest: d });
      c.noise(t + 0.03, 0.09 * len, { filter: 'bandpass', freq: rand(2500, 3500), q: 0.8, gain: 0.14 * g, grain: 180, attack: 0.01, dest: d });
      break;
    case 'stone': {
      c.noise(t, 0.025, { filter: 'bandpass', freq: rand(2200, 3200), q: 1.4, gain: 0.22 * g, attack: 0.001, dest: d });
      c.tone(t, rand(130, 170), 0.05, { type: 'triangle', freqEnd: 90, gain: 0.16 * g, attack: 0.001, dest: d });
      c.noise(t + rand(0.035, 0.05), 0.02, { filter: 'bandpass', freq: rand(2600, 3600), q: 1.6, gain: 0.1 * g, attack: 0.001, dest: d });
      break;
    }
    case 'wood': {
      c.tone(t, rand(170, 215), 0.11, { type: 'triangle', freqEnd: 140, glide: 0.08, gain: 0.26 * g, attack: 0.002, dest: d });
      c.tone(t, rand(390, 460), 0.06, { gain: 0.06 * g, attack: 0.002, dest: d });
      c.noise(t, 0.03, { filter: 'bandpass', freq: rand(800, 1100), q: 1.5, gain: 0.12 * g, attack: 0.001, dest: d });
      break;
    }
    case 'dirt':
      c.noise(t, 0.09 * len, { filter: 'bandpass', freq: rand(550, 800), q: 0.9, gain: 0.5 * g, grain: 90, attack: 0.004, dest: d });
      c.noise(t, 0.05, { color: 'brown', filter: 'lowpass', freq: 300, gain: 0.45 * g, attack: 0.002, dest: d });
      break;
    case 'water':
      c.noise(t, 0.22 * len, { filter: 'bandpass', freq: rand(1300, 2200), freqEnd: rand(600, 900), q: 0.8, gain: 0.34 * g, attack: 0.006, dest: d });
      c.noise(t, 0.08, { color: 'brown', filter: 'lowpass', freq: 500, gain: 0.12 * g, attack: 0.003, dest: d });
      for (let i = 0; i < 2; i++) c.tone(t + rand(0.03, 0.15), rand(600, 900), 0.05, { freqEnd: rand(1100, 1600), gain: 0.035 * g, attack: 0.003, dest: d });
      break;
    case 'sand':
      c.noise(t, 0.13 * len, { filter: 'highpass', freq: rand(1800, 2600), gain: 0.2 * g, grain: 260, attack: 0.02, dest: d });
      c.noise(t, 0.07, { filter: 'lowpass', freq: 700, gain: 0.2 * g, attack: 0.004, dest: d });
      break;
    default: {
      const never: never = surface;
      void never;
    }
  }
}

/** Vokal-Formanten (F1, F2) für das „Murmeln“. */
const VOWELS: readonly [number, number][] = [
  [730, 1090], [530, 1840], [400, 2000], [570, 840], [440, 1020], [660, 1700], [300, 870], [490, 1350],
];

/** Dezentes, Simlish-artiges Murmeln aus Formant-Silben. Gibt Dauer in s zurück. */
function playVoice(c: Core, t: number, pitch: number, syllables: number, gain: number, dest: AudioNode): number {
  const ctx = c.ctx;
  const base = 150 * clamp(pitch, 0.4, 1.8);
  const n = Math.round(clamp(syllables, 1, 24));
  const shift = clamp(0.85 + pitch * 0.15, 0.8, 1.2);
  // Eine Klangkette je Äußerung statt je Silbe (5 statt 5 × Silben Knoten): Die Silben folgen ohne Überlappung
  // aufeinander, Tonhöhe, Formanten und Hüllkurve werden je Silbe automatisiert – gleicher Klang.
  const os = ctx.createOscillator();
  os.type = 'sawtooth';
  const a = ctx.createBiquadFilter();
  a.type = 'bandpass';
  a.Q.value = 4;
  const b = ctx.createBiquadFilter();
  b.type = 'bandpass';
  b.Q.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  const bg = ctx.createGain();
  bg.gain.value = 0.6;
  os.connect(a).connect(g);
  os.connect(b).connect(bg).connect(g);
  g.connect(dest);
  let tt = t;
  for (let i = 0; i < n; i++) {
    const dur = rand(0.07, 0.13);
    const last = i === n - 1;
    // Satzmelodie: leicht fallend, Ende tiefer (oder Frage: höher)
    const contour = 1 + 0.12 * Math.sin((i / Math.max(1, n - 1)) * Math.PI) - (last ? 0.1 : 0);
    const f0 = base * contour * vary(90);
    os.frequency.setValueAtTime(f0, tt);
    os.frequency.linearRampToValueAtTime(f0 * rand(0.88, 1.06), tt + dur);
    const [v1, v2] = pick(VOWELS);
    a.frequency.setValueAtTime(v1 * shift, tt);
    b.frequency.setValueAtTime(v2 * shift, tt);
    const nx = pick(VOWELS);
    a.frequency.linearRampToValueAtTime(nx[0] * shift, tt + dur);
    b.frequency.linearRampToValueAtTime(nx[1] * shift, tt + dur);
    const pk = gain * rand(0.75, 1);
    g.gain.setValueAtTime(0, tt);
    g.gain.linearRampToValueAtTime(pk, tt + 0.015);
    g.gain.setValueAtTime(pk * 0.8, tt + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, tt + dur);
    const end = tt + dur;
    tt += dur + (Math.random() < 0.18 ? rand(0.1, 0.18) : rand(0.015, 0.05));
    if (last) {
      os.start(t);
      os.stop(end + 0.02);
    }
  }
  return tt - t;
}

// ───────────────────────────── Ambiente ─────────────────────────────

type AmbientKind = InteriorDef['ambient'];

interface InteriorPreset {
  /** Raumrauschen */
  room: number;
  /** Stimmengewirr-Teppich */
  murmur: number;
  fire: number;
  forge: number;
  /** Tempelsummen */
  hum: number;
  /** tiefes Gruftdröhnen */
  drone: number;
  /** heulender Luftzug */
  howl: number;
  /** Uhrticken / leises Klicken */
  ticks: number;
  bubbles: number;
  drips: number;
  /** einzelne Gesprächsfetzen */
  chatter: number;
  creaks: number;
  /** Restpegel der (gedämpften) Außenwelt */
  muffle: number;
}

const P0: InteriorPreset = { room: 0.5, murmur: 0, fire: 0, forge: 0, hum: 0, drone: 0, howl: 0, ticks: 0, bubbles: 0, drips: 0, chatter: 0, creaks: 0, muffle: 0.12 };

const INTERIOR_PRESETS: Record<AmbientKind, InteriorPreset> = {
  tavern: { ...P0, room: 0.6, murmur: 0.8, fire: 0.65, chatter: 1, creaks: 0.4 },
  shop: { ...P0, room: 0.4, ticks: 1, creaks: 0.5 },
  forge: { ...P0, room: 0.5, forge: 1, fire: 0.5 },
  herbs: { ...P0, room: 0.45, bubbles: 1, fire: 0.3, ticks: 0.2 },
  temple: { ...P0, room: 0.35, hum: 1, drips: 0.15, muffle: 0.06 },
  home: { ...P0, room: 0.45, fire: 0.45, creaks: 0.6, ticks: 0.3 },
  hall: { ...P0, room: 0.5, fire: 0.3, creaks: 0.5, ticks: 0.5, chatter: 0.15 },
  crypt: { ...P0, room: 0.2, drone: 1, howl: 1, drips: 1, muffle: 0 },
  mine: { ...P0, room: 0.25, drone: 0.7, howl: 0.5, drips: 1, muffle: 0 },
};

const DEFAULT_AMB: AmbienceState = { interior: null, nightFactor: 0, river: 0, forest: 0, village: 0, fire: 0, forge: 0 };

class Ambience {
  private c: Core;
  private outdoor: GainNode;
  private outdoorLP: BiquadFilterNode;
  private interior: GainNode;
  private shared: GainNode;
  private s: AmbienceState = { ...DEFAULT_AMB };
  private params = new Map<AudioParam, number>();
  private timers: Record<string, { at: number; rate: number }> = {};
  private phase = [rand(0, 100), rand(0, 100), rand(0, 100)];
  private murmurWalk = 0.5;
  private howlWalk = 0.5;
  private tickTock = false;
  private crickets = [0, 1, 2].map(() => ({ f: rand(4100, 5000), pan: rand(-0.8, 0.8), g: rand(0.5, 1) }));

  private windG: GainNode;
  private windF: BiquadFilterNode;
  private riverG: GainNode;
  private rustleG: GainNode;
  private fireG: GainNode;
  private forgeG: GainNode;
  private roomG: GainNode;
  private murmurG: GainNode;
  private humG: GainNode;
  private droneG: GainNode;
  private howlG: GainNode;
  private howlF: BiquadFilterNode;

  constructor(c: Core) {
    this.c = c;
    const ctx = c.ctx;
    const amb = c.buses.amb;
    this.outdoorLP = ctx.createBiquadFilter();
    this.outdoorLP.type = 'lowpass';
    this.outdoorLP.frequency.value = 16000;
    this.outdoor = ctx.createGain();
    this.outdoor.gain.value = 1;
    this.outdoor.connect(this.outdoorLP).connect(amb);
    this.interior = ctx.createGain();
    this.interior.gain.value = 0;
    this.interior.connect(amb);
    this.shared = ctx.createGain();
    this.shared.connect(amb);

    const white = ctx.createBufferSource();
    white.buffer = c.white;
    white.loop = true;
    const brown = ctx.createBufferSource();
    brown.buffer = c.brown;
    brown.loop = true;
    const white2 = ctx.createBufferSource();
    white2.buffer = c.white;
    white2.loop = true;

    const filt = (src: AudioNode, type: BiquadFilterType, f: number, q: number, dest: AudioNode, g0 = 0): [GainNode, BiquadFilterNode] => {
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = g0;
      src.connect(fl).connect(g).connect(dest);
      return [g, fl];
    };
    [this.windG, this.windF] = filt(white, 'lowpass', 500, 0.9, this.outdoor);
    const [rg, rf] = filt(white2, 'bandpass', 950, 0.35, this.outdoor);
    this.riverG = rg;
    void rf;
    [this.rustleG] = filt(white, 'bandpass', 3800, 0.7, this.outdoor);
    [this.fireG] = filt(brown, 'lowpass', 380, 0.7, this.shared);
    [this.forgeG] = filt(brown, 'bandpass', 160, 0.9, this.shared);
    [this.roomG] = filt(brown, 'lowpass', 220, 0.5, this.interior);
    const [mg, mf] = filt(white2, 'bandpass', 480, 1.4, this.interior);
    this.murmurG = mg;
    const mf2 = ctx.createBiquadFilter();
    mf2.type = 'bandpass';
    mf2.frequency.value = 1150;
    mf2.Q.value = 2;
    white2.connect(mf2).connect(mg);
    void mf;
    [this.howlG, this.howlF] = filt(white, 'bandpass', 420, 9, this.interior);
    // Hall-Send für Summen/Heulen
    const send = ctx.createGain();
    send.gain.value = 0.8;
    this.howlG.connect(send).connect(c.sends.amb);

    // Tempel-Summen und Gruft-Dröhnen
    this.humG = ctx.createGain();
    this.humG.gain.value = 0;
    this.humG.connect(this.interior);
    this.humG.connect(send);
    for (const [f, a] of [[110, 1], [165.3, 0.6], [220.6, 0.45], [330.2, 0.15]] as const) {
      const os = ctx.createOscillator();
      os.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = a * 0.25;
      os.connect(g).connect(this.humG);
      os.start();
    }
    this.droneG = ctx.createGain();
    this.droneG.gain.value = 0;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 260;
    dlp.connect(this.droneG).connect(this.interior);
    for (const f of [41.2, 41.6, 61.8, 82.0]) {
      const os = ctx.createOscillator();
      os.type = 'triangle';
      os.frequency.value = f;
      os.connect(dlp);
      os.start();
    }
    white.start(0, rand(0, 2));
    white2.start(0, rand(0, 2));
    brown.start(0, rand(0, 3));
  }

  set(s: AmbienceState): void {
    this.s = {
      interior: s.interior && s.interior in INTERIOR_PRESETS ? s.interior : null,
      nightFactor: clamp01(s.nightFactor),
      river: clamp01(s.river),
      forest: clamp01(s.forest),
      village: clamp01(s.village),
      fire: clamp01(s.fire),
      forge: clamp01(s.forge),
    };
  }

  /** setzt einen Parameter weich, aber nur bei merklicher Änderung */
  private ramp(p: AudioParam, v: number, tc = 0.5): void {
    v = fin(v, 0);
    const last = this.params.get(p);
    if (last !== undefined && Math.abs(last - v) < Math.max(0.0015, Math.abs(v) * 0.02)) return;
    this.params.set(p, v);
    p.setTargetAtTime(v, this.c.now, tc);
  }

  /** Zufallsereignis mit mittlerer Rate (pro Sekunde); exponentielle Wartezeiten. */
  private due(key: string, now: number, rate: number, first = 1): boolean {
    const wait = (r: number): number => Math.min(60, -Math.log(1 - Math.random() * 0.98) / r);
    let tm = this.timers[key];
    if (!tm) tm = this.timers[key] = { at: now + rand(0.2, first), rate };
    if (!(rate > 0.0001)) {
      tm.at = Math.max(tm.at, now + 0.5);
      tm.rate = 0;
      return false;
    }
    if (rate > tm.rate * 1.6 + 0.005) {
      // deutlich dichter geworden (z. B. Wald betreten) → Wartezeit neu würfeln
      tm.at = Math.min(tm.at, now + Math.min(wait(rate), first));
      tm.rate = rate;
    }
    if (now < tm.at) return false;
    tm.at = now + wait(rate);
    tm.rate = rate;
    return true;
  }

  tick(now: number): void {
    const s = this.s;
    const c = this.c;
    const inside = s.interior !== null;
    const pr = s.interior ? INTERIOR_PRESETS[s.interior] : null;
    const day = 1 - s.nightFactor;
    const ph = this.phase;
    const gust = clamp01(0.5 + 0.3 * Math.sin(now * 0.13 + ph[0]) + 0.2 * Math.sin(now * 0.37 + ph[1]) + 0.1 * Math.sin(now * 0.91 + ph[2]));

    // Außen
    this.ramp(this.outdoor.gain, inside ? (pr ? pr.muffle : 0) : 1, 0.6);
    this.ramp(this.outdoorLP.frequency, inside ? 420 : 16000, 0.4);
    this.ramp(this.windG.gain, (0.06 + 0.13 * gust * gust) * (1 - 0.35 * s.village), 0.8);
    this.ramp(this.windF.frequency, 260 + 650 * gust, 0.8);
    this.ramp(this.riverG.gain, Math.pow(s.river, 1.4) * 0.3, 0.6);
    this.ramp(this.rustleG.gain, s.forest * (0.03 + 0.09 * gust * gust), 0.6);

    // gemeinsam (Feuer/Esse)
    const fire = pr ? pr.fire : s.fire;
    const forge = pr ? Math.max(pr.forge, s.forge * 0.3) : s.forge;
    this.ramp(this.fireG.gain, fire * 0.12, 0.5);
    this.ramp(this.forgeG.gain, forge * (0.08 + 0.05 * Math.sin(now * 0.8)), 0.4);

    // innen
    this.ramp(this.interior.gain, inside ? 1 : 0, 0.6);
    this.murmurWalk = clamp(this.murmurWalk + rand(-0.12, 0.12), 0.25, 1);
    this.howlWalk = clamp(this.howlWalk + rand(-0.08, 0.08), 0, 1);
    this.ramp(this.roomG.gain, (pr ? pr.room : 0) * 0.14, 0.6);
    this.ramp(this.murmurG.gain, (pr ? pr.murmur : 0) * 0.1 * this.murmurWalk, 0.25);
    this.ramp(this.humG.gain, (pr ? pr.hum : 0) * 0.08 * (0.85 + 0.15 * Math.sin(now * 0.4)), 1.2);
    this.ramp(this.droneG.gain, (pr ? pr.drone : 0) * 0.035, 1.2);
    this.ramp(this.howlG.gain, (pr ? pr.howl : 0) * 0.06 * this.howlWalk * this.howlWalk, 0.7);
    this.ramp(this.howlF.frequency, 300 + 500 * this.howlWalk, 0.9);

    const t = now + rand(0.03, 0.12);
    const outdoorDest = this.outdoor;

    // ── Ereignisse draußen ──
    const out = inside ? 0 : 1;
    if (this.due('bird', now, out * day * day * (0.2 + 0.5 * s.forest) * (1 - 0.6 * s.village) * 0.9)) this.bird(t, outdoorDest, 0.55 + 0.45 * (1 - s.village));
    if (this.due('cricket', now, out * Math.max(0, s.nightFactor - 0.25) * 4)) this.cricket(t, outdoorDest, s.nightFactor);
    if (this.due('owl', now, out * Math.max(0, s.nightFactor - 0.5) * (0.02 + 0.04 * s.forest), 12)) this.owl(t, outdoorDest);
    if (this.due('chatter', now, out * s.village * (0.05 + 0.3 * day))) this.chatter(t, outdoorDest, 0.022 * s.village, 900);
    if (this.due('vhammer', now, out * s.village * day * 0.07, 6)) this.hammerSeq(t, outdoorDest, 0.035 * s.village, true);
    if (this.due('frog', now, out * s.river * s.nightFactor * 0.25)) this.frog(t, outdoorDest);
    if (this.due('water', now, out * s.river * 1.2)) this.burble(t, outdoorDest, 0.025 * s.river);

    // ── gemeinsam ──
    if (this.due('crackle', now, fire * 9)) this.crackle(t, this.shared, fire);
    if (this.due('forge', now, forge * 0.3, 2)) this.hammerSeq(t, this.shared, 0.09 * forge, false);
    if (this.due('bellows', now, forge * 0.12, 3)) c.noise(t, 1.4, { color: 'brown', filter: 'lowpass', freq: 500, gain: 0.25 * forge, attack: 0.6, dest: this.shared });

    // ── innen ──
    if (pr) {
      const id = this.interior;
      if (this.due('ichat', now, pr.chatter * 0.9)) this.chatter(t, id, 0.04 * pr.chatter, 1600);
      if (this.due('clink', now, pr.murmur * 0.25)) clink(c, t, rand(1700, 2600), 0.012, c.route('amb', 0.1, rand(-0.7, 0.7)), 0.25);
      if (this.due('laugh', now, pr.murmur * 0.04, 5)) this.laugh(t, id);
      if (pr.ticks > 0 && this.due('tick', now, pr.ticks * 1.2)) {
        this.tickTock = !this.tickTock;
        c.noise(t, 0.012, { filter: 'bandpass', freq: this.tickTock ? 3200 : 2500, q: 4, gain: 0.05 * pr.ticks, attack: 0.001, dest: id });
      }
      if (this.due('bubble', now, pr.bubbles * 4)) this.bubble(t, id, pr.bubbles);
      if (this.due('drip', now, pr.drips * 0.35)) this.drip(t, pr.drips);
      if (this.due('creak', now, pr.creaks * 0.04, 6)) creak(c, t, rand(0.3, 0.6), rand(50, 70), rand(70, 100), 0.012 * pr.creaks, c.route('amb', 0.2, rand(-0.6, 0.6)));
      if (s.interior === 'crypt' && this.due('stone', now, 0.03, 10)) c.noise(t, 0.6, { color: 'brown', filter: 'bandpass', freq: 300, q: 1, gain: 0.08, grain: 25, attack: 0.1, dest: c.route('amb', 0.8, rand(-0.8, 0.8)) });
    }
  }

  private bird(t: number, dest: AudioNode, v: number): void {
    const c = this.c;
    // fester Panner aus dem Vorrat; jede Rufserie läuft über EINEN Oszillator (Core.toneSeq)
    const d = c.pannerTo(dest, rand(-0.9, 0.9));
    const g = 0.03 * v * rand(0.5, 1);
    const kind = Math.floor(Math.random() * 4);
    const notes: SeqNote[] = [];
    if (kind === 0) {
      // Zwitscher-Serie (Ruf 0,07 s, Abstand ≥ 0,09 s)
      const base = rand(2800, 4600);
      const n = 2 + Math.floor(Math.random() * 5);
      let tt = t;
      for (let i = 0; i < n; i++) {
        notes.push({ t: tt, f: base * rand(0.95, 1.08), dur: 0.07, fEnd: base * rand(0.65, 1.3), glide: 0.06 });
        tt += rand(0.09, 0.13);
      }
      c.toneSeq(notes, { gain: g, attack: 0.008, dest: d });
    } else if (kind === 1) {
      // Triller
      const base = rand(3200, 4400);
      const n = 6 + Math.floor(Math.random() * 6);
      for (let i = 0; i < n; i++) notes.push({ t: t + i * 0.045, f: base * (1 - i * 0.012), dur: 0.035 });
      c.toneSeq(notes, { gain: g * 0.8, attack: 0.004, dest: d });
    } else if (kind === 2) {
      // Amsel-artiges Flöten
      const scale = [0, 2, 4, 7, 9, 12];
      const root = rand(1500, 2200);
      let tt = t;
      const n = 3 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        const f = root * Math.pow(2, pick(scale) / 12);
        const dur = rand(0.08, 0.2);
        notes.push({ t: tt, f, dur, fEnd: f * rand(0.9, 1.15) });
        tt += dur + rand(0.02, 0.08);
      }
      c.toneSeq(notes, { gain: g * 1.1, attack: 0.02, vib: [30, 18], dest: d });
    } else {
      // Zweiton-Ruf (Meise)
      const hi = rand(4200, 5200);
      const lo = hi * rand(0.7, 0.8);
      for (let i = 0; i < 3; i++) {
        notes.push({ t: t + i * 0.3, f: hi, dur: 0.09 });
        notes.push({ t: t + i * 0.3 + 0.13, f: lo, dur: 0.11 });
      }
      c.toneSeq(notes, { gain: g, attack: 0.01, dest: d });
    }
  }

  private cricket(t: number, dest: AudioNode, night: number): void {
    const cr = pick(this.crickets);
    const p = this.c.pannerTo(dest, cr.pan);
    const n = 3 + Math.floor(Math.random() * 2);
    const notes: SeqNote[] = [];
    for (let i = 0; i < n; i++) notes.push({ t: t + i * 0.042, f: cr.f, dur: 0.028 });
    this.c.toneSeq(notes, { gain: 0.009 * cr.g * night, attack: 0.004, dest: p });
  }

  private owl(t: number, dest: AudioNode): void {
    const c = this.c;
    const d = c.ctx.createGain();
    d.connect(dest);
    const s = c.ctx.createGain();
    s.gain.value = 0.6;
    d.connect(s).connect(c.sends.amb);
    const f = rand(360, 420);
    c.tone(t, f, 0.32, { freqEnd: f * 0.93, gain: 0.05, attack: 0.08, lp: 900, dest: d });
    c.tone(t + 0.55, f * 1.02, 0.18, { freqEnd: f * 0.95, gain: 0.035, attack: 0.05, lp: 900, dest: d });
    c.tone(t + 0.8, f, 0.6, { freqEnd: f * 0.9, gain: 0.05, attack: 0.1, vib: [15, 6], lp: 900, dest: d });
  }

  private frog(t: number, dest: AudioNode): void {
    const n = 2 + Math.floor(Math.random() * 3);
    const f = rand(180, 260);
    for (let i = 0; i < n; i++) this.c.tone(t + i * 0.22, f, 0.12, { type: 'sawtooth', freqEnd: f * 0.85, gain: 0.012, attack: 0.01, lp: 700, dest });
  }

  private burble(t: number, dest: AudioNode, g: number): void {
    const f = rand(400, 1000);
    this.c.tone(t, f, 0.05, { freqEnd: f * rand(1.3, 1.9), gain: g, attack: 0.005, dest });
  }

  private chatter(t: number, dest: AudioNode, g: number, lp: number): void {
    const ctx = this.c.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    f.connect(this.c.pannerTo(dest, rand(-0.8, 0.8)));
    playVoice(this.c, t, rand(0.6, 1.4), 3 + Math.floor(Math.random() * 7), g, f);
  }

  private laugh(t: number, dest: AudioNode): void {
    const ctx = this.c.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    f.connect(dest);
    const base = rand(160, 260);
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.c.tone(t + i * 0.14, base * (1.15 - i * 0.04), 0.09, { type: 'sawtooth', freqEnd: base * 0.9, gain: 0.012, attack: 0.01, dest: f });
  }

  private crackle(t: number, dest: AudioNode, fire: number): void {
    const c = this.c;
    const n = Math.random() < 0.3 ? 2 + Math.floor(Math.random() * 3) : 1;
    for (let i = 0; i < n; i++) {
      c.noise(t + i * rand(0.01, 0.04), rand(0.004, 0.014), { filter: 'highpass', freq: rand(1200, 4000), gain: rand(0.03, 0.12) * fire, attack: 0.0008, dest });
    }
    if (Math.random() < 0.08) c.tone(t, rand(90, 160), 0.06, { gain: 0.06 * fire, attack: 0.002, dest });
  }

  private hammerSeq(t: number, dest: AudioNode, g: number, distant: boolean): void {
    const c = this.c;
    const d = c.ctx.createBiquadFilter();
    d.type = 'lowpass';
    d.frequency.value = distant ? 1800 : 9000;
    const p = c.ctx.createStereoPanner();
    p.pan.value = distant ? rand(-0.7, 0.7) : rand(-0.2, 0.2);
    d.connect(p).connect(dest);
    const s = c.ctx.createGain();
    s.gain.value = distant ? 0.5 : 0.2;
    p.connect(s).connect(c.sends.amb);
    const n = 2 + Math.floor(Math.random() * 4);
    const f = rand(1150, 1450);
    for (let i = 0; i < n; i++) {
      const tt = t + i * rand(0.42, 0.5);
      const last = i === n - 1;
      c.bell(tt, f * (last ? 1.06 : 1), last ? 0.7 : 0.45, g * (last ? 0.7 : 1), d, COIN_PARTIALS);
      c.noise(tt, 0.03, { filter: 'bandpass', freq: 2500, q: 1, gain: g * 0.8, attack: 0.001, dest: d });
    }
  }

  private bubble(t: number, dest: AudioNode, v: number): void {
    const f = rand(250, 600);
    this.c.tone(t, f, rand(0.04, 0.09), { freqEnd: f * rand(1.6, 2.4), gain: 0.03 * v, attack: 0.004, dest });
    if (Math.random() < 0.3) this.c.noise(t, 0.3, { filter: 'lowpass', freq: 600, gain: 0.03 * v, grain: 40, attack: 0.05, dest });
  }

  private drip(t: number, v: number): void {
    const c = this.c;
    const d = c.route('amb', 1.2, rand(-0.8, 0.8));
    const f = rand(900, 1600);
    c.tone(t, f, 0.08, { freqEnd: f * rand(1.8, 2.4), glide: 0.05, gain: 0.05 * v, attack: 0.002, dest: d });
  }
}

// ───────────────────────────── Musik ─────────────────────────────

const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
} as const;

interface MoodDef {
  /** Grundton (MIDI) */
  root: number;
  mode: readonly number[];
  /** Sekunden pro Rasterschritt */
  step: number;
  barSteps: number;
  /** Schritte pro Schlag */
  beat: number;
  /** Akkordstufen (0 = Tonika) pro Takt; B-Teil optional */
  prog: number[];
  progB?: number[];
  gain: number;
  drone: number;
  /** Wahrscheinlichkeit pro Schritt für Harfen-Arpeggio */
  harp: number;
  harpOct: number;
  /** Lautenmuster (Zeichen pro Schritt: B Bass, F Quinte, c Akkordton, s Schlag, . Pause) */
  lute?: string[];
  /** Wahrscheinlichkeit, auf einem Schritt einen Flötenton zu beginnen */
  flute: number;
  fluteOct: number;
  pad: number;
  choir: number;
  drum: number;
  bright: number;
  /** Wahrscheinlichkeit einer stillen Phrase */
  rest: number;
  /** Hallanteil */
  wet: number;
  bellChance?: number;
}

const MOODS: Record<Exclude<MusicMood, 'none'>, MoodDef> = {
  menu: { root: 50, mode: MODES.aeolian, step: 0.3, barSteps: 8, beat: 2, prog: [0, 5, 2, 6, 0, 3, 4, 0], progB: [5, 3, 0, 4, 5, 6, 4, 4], gain: 0.9, drone: 0.5, harp: 0.75, harpOct: 0, flute: 0.22, fluteOct: 1, pad: 0.35, choir: 0, drum: 0, bright: 0.45, rest: 0.15, wet: 0.6 },
  village: { root: 50, mode: MODES.dorian, step: 0.21, barSteps: 6, beat: 3, prog: [0, 0, 3, 0, 6, 6, 3, 4], progB: [3, 3, 0, 0, 6, 4, 0, 0], gain: 0.75, drone: 0.25, harp: 0.12, harpOct: 1, lute: ['B.cF.c', 'B.cFcc', 'Bc.Fc.'], flute: 0.32, fluteOct: 1, pad: 0, choir: 0, drum: 0, bright: 0.6, rest: 0.12, wet: 0.35 },
  night: { root: 57, mode: MODES.aeolian, step: 0.42, barSteps: 8, beat: 2, prog: [0, 5, 3, 4, 0, 5, 6, 4], gain: 0.75, drone: 0.4, harp: 0.22, harpOct: 0, flute: 0.08, fluteOct: 0, pad: 0.4, choir: 0, drum: 0, bright: 0.35, rest: 0.3, wet: 0.75 },
  tavern: { root: 55, mode: MODES.mixolydian, step: 0.18, barSteps: 6, beat: 3, prog: [0, 0, 6, 6, 0, 0, 4, 0], progB: [3, 3, 0, 0, 6, 6, 4, 4], gain: 0.7, drone: 0, harp: 0, harpOct: 1, lute: ['BccFcc', 'BcsFcs', 'BscFsc'], flute: 0.55, fluteOct: 1, pad: 0, choir: 0, drum: 0.7, bright: 0.7, rest: 0.08, wet: 0.25 },
  temple: { root: 53, mode: MODES.lydian, step: 0.5, barSteps: 8, beat: 2, prog: [0, 4, 5, 3, 0, 1, 4, 0], gain: 0.8, drone: 0.3, harp: 0.08, harpOct: 1, flute: 0, fluteOct: 1, pad: 0, choir: 0.9, drum: 0, bright: 0.4, rest: 0.05, wet: 1 },
  forest: { root: 52, mode: MODES.dorian, step: 0.32, barSteps: 6, beat: 3, prog: [0, 3, 0, 6, 0, 3, 4, 0], gain: 1.0, drone: 0.25, harp: 0.3, harpOct: 1, flute: 0.2, fluteOct: 1, pad: 0.3, choir: 0, drum: 0, bright: 0.5, rest: 0.25, wet: 0.7 },
  ruin: { root: 52, mode: MODES.phrygian, step: 0.45, barSteps: 8, beat: 2, prog: [0, 1, 0, 6, 0, 1, 5, 0], gain: 1.1, drone: 0.7, harp: 0.14, harpOct: -1, flute: 0.06, fluteOct: 0, pad: 0.4, choir: 0, drum: 0, bright: 0.3, rest: 0.3, wet: 0.85 },
  crypt: { root: 48, mode: MODES.phrygian, step: 0.6, barSteps: 8, beat: 2, prog: [0, 1, 0, 0, 5, 1, 0, 0], gain: 1.2, drone: 0.9, harp: 0.07, harpOct: -1, flute: 0, fluteOct: 0, pad: 0, choir: 0.3, drum: 0, bright: 0.25, rest: 0.4, wet: 1, bellChance: 0.06 },
};

/** Note einer (auch negativen) Skalenstufe */
function scaleNote(def: MoodDef, deg: number): number {
  const o = Math.floor(deg / 7);
  const i = ((deg % 7) + 7) % 7;
  return def.root + 12 * o + def.mode[i];
}

class MusicVoice {
  readonly mood: MusicMood;
  readonly out: GainNode;
  private def: MoodDef;
  private c: Core;
  private dest: AudioNode;
  next: number;
  private stepIdx = 0;
  private bar = 0;
  private chord = 0;
  private section = 0;
  private restBar = false;
  private mel = 9;
  private phraseLeft = 0;
  private fluteBusyUntil = 0;
  private lutePat = '';
  private arp = 0;
  stopAt = Infinity;

  constructor(c: Core, mood: Exclude<MusicMood, 'none'>, start: number) {
    this.c = c;
    this.mood = mood;
    this.def = MOODS[mood];
    this.out = c.ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.setValueAtTime(0, c.now);
    this.out.gain.setTargetAtTime(this.def.gain * 3, c.now + 0.2, 1.1);
    this.out.connect(c.buses.music);
    const s = c.ctx.createGain();
    s.gain.value = this.def.wet;
    this.out.connect(s).connect(c.sends.music);
    this.dest = this.out;
    this.next = start;
    this.mel = 7 * this.def.fluteOct + 4;
  }

  fadeOut(now: number): void {
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.setTargetAtTime(0, now, 0.9);
    this.stopAt = now + 5;
  }

  dispose(): void {
    try {
      this.out.disconnect();
    } catch {
      /* bereits getrennt */
    }
  }

  schedule(until: number): void {
    const d = this.def;
    if (this.next < this.c.now - 0.25) {
      // zu weit zurückgefallen (Tab im Hintergrund) → neu ansetzen
      this.next = this.c.now + 0.1;
    }
    while (this.next < until && this.next < this.stopAt - 4) {
      this.stepAt(this.next);
      this.next += d.step * (this.def.drum > 0 ? 1 : rand(0.97, 1.03));
    }
  }

  private freq(deg: number, oct = 0): number {
    return mtof(scaleNote(this.def, deg) + 12 * oct);
  }

  private stepAt(t: number): void {
    const d = this.def;
    const c = this.c;
    const pos = this.stepIdx % d.barSteps;
    const barDur = d.step * d.barSteps;
    if (pos === 0) {
      if (this.bar % 8 === 0 && this.bar > 0) this.section = d.progB && Math.random() < 0.5 ? 1 : 0;
      const prog = this.section === 1 && d.progB ? d.progB : d.prog;
      this.chord = prog[this.bar % prog.length];
      this.restBar = Math.random() < d.rest && this.bar % 8 !== 0;
      this.lutePat = d.lute ? pick(d.lute) : '';
      if (d.drone > 0 && this.bar % 2 === 0) {
        for (const [m, a] of [[0, 1], [7, 0.55]] as const) {
          c.tone(t, mtof(d.root - 12 + m), barDur * 2 + 1.5, { type: 'triangle', gain: 0.05 * d.drone * a, attack: 1.4, lp: 420, dest: this.dest });
        }
      }
      if (d.pad > 0 && !this.restBar) this.padChord(t, barDur + 0.8, 0.028 * d.pad);
      if (d.choir > 0 && (!this.restBar || this.mood === 'temple')) {
        const fr = [0, 2, 4].map((k) => this.freq(this.chord + k, 0));
        choir(c, t, fr, barDur + 1.2, 0.045 * d.choir, this.dest, Math.min(1.5, barDur * 0.4));
      }
      if (d.bellChance && Math.random() < d.bellChance) c.bell(t, mtof(d.root + 12), 4, 0.04, this.dest, BELL_PARTIALS);
      this.bar++;
    }
    const onBeat = pos % d.beat === 0;

    // Laute
    if (this.lutePat) {
      const ch = this.lutePat[pos] ?? '.';
      const gl = 0.2;
      if (ch === 'B') c.pluck(t, this.freq(this.chord, -1), gl * 1.1, this.dest, d.bright * 0.8, 1.4);
      else if (ch === 'F') c.pluck(t, this.freq(this.chord + 4, -1), gl * 0.9, this.dest, d.bright * 0.8, 1.2);
      else if (ch === 'c') c.pluck(t, this.freq(this.chord + pick([0, 2, 4, 7]), 0), gl * 0.7, this.dest, d.bright, 0.9);
      else if (ch === 's') [0, 2, 4].forEach((k, i) => c.pluck(t + i * 0.018, this.freq(this.chord + k, 0), gl * 0.5, this.dest, d.bright, 0.8));
    }

    // Trommel (Rahmentrommel)
    if (d.drum > 0 && (pos === 0 || pos === d.beat)) {
      c.tone(t, pos === 0 ? 95 : 120, 0.18, { freqEnd: 55, glide: 0.12, gain: 0.12 * d.drum, attack: 0.002, dest: this.dest });
      c.noise(t, 0.05, { filter: 'bandpass', freq: 900, q: 1, gain: 0.02 * d.drum, attack: 0.001, dest: this.dest });
    } else if (d.drum > 0 && Math.random() < 0.25) {
      c.noise(t, 0.04, { filter: 'bandpass', freq: 1400, q: 1, gain: 0.015 * d.drum, attack: 0.001, dest: this.dest });
    }

    // Harfe
    if (d.harp > 0 && !this.restBar && Math.random() < d.harp) {
      const seq = [0, 2, 4, 7, 9, 11, 9, 7, 4, 2];
      const deg = this.chord + seq[this.arp % seq.length];
      this.arp++;
      c.pluck(t, this.freq(deg, d.harpOct), onBeat ? 0.17 : 0.12, this.dest, d.bright, 2.2);
    } else if (pos === 0) this.arp = 0;

    // Flöte / Melodie
    if (d.flute > 0 && t >= this.fluteBusyUntil && !this.restBar) {
      if (this.phraseLeft <= 0) {
        if (onBeat && Math.random() < d.flute * 0.6) this.phraseLeft = 4 + Math.floor(Math.random() * 6);
      } else if (Math.random() < (onBeat ? d.flute + 0.25 : d.flute * 0.6)) {
        this.phraseLeft--;
        const chordTones = [0, 2, 4].map((k) => this.chord + k);
        let step = pick([-2, -1, -1, 1, 1, 2, 0, -3, 3]);
        if (this.phraseLeft === 0 || pos === 0) {
          // Phrasenende/Taktbeginn: zum nächsten Akkordton
          const target = chordTones.map((k) => k + 7 * Math.round((this.mel - k) / 7));
          let best = target[0];
          for (const x of target) if (Math.abs(x - this.mel) < Math.abs(best - this.mel)) best = x;
          step = best - this.mel;
        }
        const lo = 7 * d.fluteOct - 1;
        const hi = 7 * d.fluteOct + 10;
        this.mel = clamp(this.mel + step, lo, hi);
        const beats = this.phraseLeft === 0 ? pick([2, 3, 4]) : pick([1, 1, 1, 2, 2, 3]);
        const dur = Math.min(barDur, (beats * d.step * d.beat) / (d.drum > 0 ? 2 : 1));
        this.flute(t, mtof(scaleNote(d, this.mel) + 12), dur, 0.05);
        this.fluteBusyUntil = t + dur * 0.92;
      }
    }
    this.stepIdx++;
  }

  private flute(t: number, f: number, dur: number, g: number): void {
    const c = this.c;
    const attack = Math.min(0.08, dur * 0.3);
    c.tone(t, f, dur + 0.15, { gain: g, attack, vib: [14, 5.2], dest: this.dest });
    c.tone(t, f * 2, dur + 0.1, { type: 'triangle', gain: g * 0.12, attack, dest: this.dest });
    c.noise(t, Math.min(dur, 0.25), { filter: 'bandpass', freq: f * 2, q: 1.5, gain: g * 0.35, attack: 0.02, dest: this.dest });
  }

  private padChord(t: number, dur: number, g: number): void {
    const ctx = this.c.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 750;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(g, t + Math.min(1.2, dur * 0.4));
    env.gain.setValueAtTime(g, t + dur * 0.6);
    env.gain.linearRampToValueAtTime(0, t + dur);
    lp.connect(env).connect(this.dest);
    for (const k of [0, 2, 4]) {
      const f = this.freq(this.chord + k, 0);
      for (const det of [-7, 6]) {
        const os = ctx.createOscillator();
        os.type = 'sawtooth';
        os.frequency.value = f;
        os.detune.value = det;
        os.connect(lp);
        os.start(t);
        os.stop(t + dur + 0.05);
      }
    }
  }
}

// ───────────────────────────── Kreaturen & Fähigkeiten (A, additiv) ─────────────────────────────

/** Laute der Kreaturen und Klänge der Fähigkeiten (RollBerry World, docs/SPEC_WELT.md §3/§4) */
export type CreatureSfxId =
  // Kreaturen
  | 'growl' | 'howl' | 'snarl' | 'yelp' | 'squeak' | 'hiss' | 'skitter' | 'goblin_shout' | 'goblin_chatter'
  | 'bone_creak' | 'shamble' | 'bone_rattle' | 'notice' | 'lost' | 'touch' | 'bounce' | 'web_shot' | 'web_burn' | 'heartbeat'
  | 'calm' | 'rise' | 'parley'
  // Fähigkeiten
  | 'ab_shout' | 'ab_aura' | 'ab_dust' | 'ab_orb' | 'ab_sparks' | 'ab_mist' | 'ab_shadow' | 'ab_throw' | 'ab_clack' | 'ab_smoke'
  | 'ab_holy' | 'ab_dome' | 'ab_trail' | 'ab_soothe' | 'ab_song' | 'ab_inspire' | 'ab_echo' | 'ab_shimmer' | 'ab_splash' | 'ab_bait'
  | 'ab_end';

export const CREATURE_SFX_IDS: readonly CreatureSfxId[] = [
  'growl', 'howl', 'snarl', 'yelp', 'squeak', 'hiss', 'skitter', 'goblin_shout', 'goblin_chatter',
  'bone_creak', 'shamble', 'bone_rattle', 'notice', 'lost', 'touch', 'bounce', 'web_shot', 'web_burn', 'heartbeat',
  'calm', 'rise', 'parley',
  'ab_shout', 'ab_aura', 'ab_dust', 'ab_orb', 'ab_sparks', 'ab_mist', 'ab_shadow', 'ab_throw', 'ab_clack', 'ab_smoke',
  'ab_holy', 'ab_dome', 'ab_trail', 'ab_soothe', 'ab_song', 'ab_inspire', 'ab_echo', 'ab_shimmer', 'ab_splash', 'ab_bait',
  'ab_end',
];

/** Raues Knurren: verstimmte Sägezähne durch Tiefpass, unruhig moduliert */
function growlTone(c: Core, t: number, f: number, dur: number, gain: number, dest: AudioNode): void {
  c.tone(t, f, dur, { type: 'sawtooth', freqEnd: f * 0.85, gain, attack: 0.08, vib: [70, 13], lp: 520, dest });
  c.tone(t, f * 1.02, dur, { type: 'sawtooth', freqEnd: f * 0.8, gain: gain * 0.7, attack: 0.1, vib: [90, 9], lp: 380, dest });
  c.noise(t, dur, { color: 'brown', filter: 'bandpass', freq: 320, q: 1.4, gain: gain * 1.3, grain: 26, attack: 0.08, dest });
}

/** Spielt einen Kreaturen-/Fähigkeitsklang zum Zeitpunkt t. v = Lautstärke, p = Tonhöhe, pan = Stereo */
function playCreatureSfx(c: Core, id: CreatureSfxId, t: number, v: number, p: number, pan: number): void {
  const dry = (wet = 0): AudioNode => c.route('fx', wet, pan);
  switch (id) {
    case 'growl': {
      growlTone(c, t, 78 * p, rand(0.7, 1.1), 0.16 * v, dry(0.15));
      break;
    }
    case 'howl': {
      const d = dry(0.9);
      const f = 410 * p;
      c.tone(t, f * 0.8, 2.4, { type: 'triangle', freqEnd: f * 1.45, glide: 0.7, gain: 0.07 * v, attack: 0.35, vib: [25, 5], lp: 1800, dest: d });
      c.tone(t + 0.7, f * 1.45, 1.6, { freqEnd: f * 1.05, gain: 0.06 * v, attack: 0.05, vib: [35, 5.5], dest: d });
      c.noise(t, 2.2, { filter: 'bandpass', freq: f * 1.2, q: 6, gain: 0.02 * v, attack: 0.5, dest: d });
      break;
    }
    case 'snarl': {
      const d = dry(0.1);
      growlTone(c, t, 105 * p, 0.32, 0.2 * v, d);
      c.noise(t + 0.18, 0.08, { filter: 'bandpass', freq: 1400, q: 1.5, gain: 0.22 * v, attack: 0.002, dest: d });
      knock(c, t + 0.22, 0.12 * v, d);
      break;
    }
    case 'yelp': {
      const d = dry(0.2);
      c.tone(t, 820 * p, 0.16, { type: 'triangle', freqEnd: 1350 * p, glide: 0.06, gain: 0.12 * v, attack: 0.005, dest: d });
      c.tone(t + 0.18, 1100 * p, 0.28, { type: 'triangle', freqEnd: 640 * p, gain: 0.09 * v, attack: 0.01, vib: [40, 9], dest: d });
      break;
    }
    case 'squeak': {
      const d = dry(0.05);
      for (let i = 0; i < 2; i++) c.tone(t + i * rand(0.09, 0.14), rand(2300, 2700) * p, 0.06, { freqEnd: rand(3000, 3400) * p, gain: 0.06 * v, attack: 0.003, dest: d });
      break;
    }
    case 'hiss': {
      const d = dry(0.15);
      c.noise(t, 0.55, { filter: 'highpass', freq: 3200 * p, gain: 0.11 * v, attack: 0.04, grain: 12, dest: d });
      c.noise(t, 0.4, { filter: 'bandpass', freq: 6000, q: 2, gain: 0.05 * v, attack: 0.02, dest: d });
      break;
    }
    case 'skitter': {
      const d = dry(0.05);
      for (let i = 0; i < 7; i++) c.noise(t + i * rand(0.035, 0.06), 0.015, { filter: 'bandpass', freq: rand(2500, 4200) * p, q: 3, gain: 0.07 * v, attack: 0.001, dest: d });
      break;
    }
    case 'goblin_shout': {
      const d = dry(0.2);
      playVoice(c, t, 1.75 * p, 4, 0.34 * v, d);
      c.tone(t, 340 * p, 0.42, { type: 'square', freqEnd: 460 * p, gain: 0.025 * v, attack: 0.02, lp: 1600, dest: d });
      break;
    }
    case 'goblin_chatter': {
      playVoice(c, t, 1.6 * p, Math.round(rand(2, 5)), 0.12 * v, dry(0.1));
      break;
    }
    case 'bone_creak': {
      const d = dry(0.25);
      c.noise(t, 0.45, { filter: 'bandpass', freq: 780 * p, freqEnd: 520 * p, q: 9, gain: 0.1 * v, grain: 34, attack: 0.03, dest: d });
      c.noise(t + 0.1, 0.25, { filter: 'bandpass', freq: 1500 * p, q: 7, gain: 0.04 * v, grain: 50, attack: 0.02, dest: d });
      break;
    }
    case 'shamble': {
      const d = dry(0.15);
      c.noise(t, 0.32, { color: 'brown', filter: 'lowpass', freq: 900, freqEnd: 400, gain: 0.12 * v, grain: 18, attack: 0.04, dest: d });
      knock(c, t + 0.05, 0.05 * v, d);
      break;
    }
    case 'bone_rattle': {
      const d = dry(0.3);
      for (let i = 0; i < 11; i++) {
        const tt = t + i * rand(0.03, 0.07) + i * i * 0.004;
        c.tone(tt, rand(900, 1600) * p, 0.05, { type: 'triangle', freqEnd: rand(500, 800), gain: 0.07 * v * (1 - i / 14), attack: 0.001, dest: d });
      }
      thud(c, t + 0.45, 90, 0.15 * v, d, 0.2);
      break;
    }
    case 'notice': {
      const d = dry(0.35);
      c.tone(t, mtof(50) * p, 0.7, { type: 'triangle', gain: 0.09 * v, attack: 0.01, lp: 1400, dest: d });
      c.tone(t + 0.05, mtof(51) * p, 0.75, { type: 'triangle', gain: 0.08 * v, attack: 0.01, lp: 1400, dest: d });
      c.tone(t, mtof(74) * p, 0.35, { gain: 0.04 * v, attack: 0.005, vib: [30, 11], dest: d });
      c.noise(t, 0.4, { filter: 'bandpass', freq: 600, freqEnd: 1800, q: 1.2, gain: 0.05 * v, attack: 0.25, dest: d });
      break;
    }
    case 'lost': {
      const d = dry(0.3);
      c.tone(t, mtof(67) * p, 0.3, { type: 'triangle', freqEnd: mtof(72) * p, glide: 0.25, gain: 0.04 * v, attack: 0.02, dest: d });
      break;
    }
    case 'touch': {
      const d = dry(0.1);
      thud(c, t, 85 * p, 0.32 * v, d, 0.22);
      c.noise(t, 0.12, { filter: 'bandpass', freq: 1100, q: 0.9, gain: 0.16 * v, attack: 0.002, dest: d });
      c.tone(t + 0.02, 220 * p, 0.25, { type: 'triangle', freqEnd: 120, gain: 0.07 * v, attack: 0.003, dest: d });
      break;
    }
    case 'bounce': {
      const d = dry(0.6);
      c.bell(t, mtof(84) * p, 0.9, 0.06 * v, d, CHIME_PARTIALS);
      whoosh(c, t, 0.2, 2400, 700, 0.07 * v, d);
      break;
    }
    case 'web_shot': {
      const d = dry(0.1);
      c.noise(t, 0.18, { filter: 'bandpass', freq: 2600 * p, freqEnd: 700 * p, q: 2.5, gain: 0.13 * v, attack: 0.004, dest: d });
      c.tone(t, 900 * p, 0.12, { type: 'triangle', freqEnd: 300, gain: 0.04 * v, attack: 0.003, dest: d });
      break;
    }
    case 'web_burn': {
      const d = dry(0.2);
      c.noise(t, 0.9, { filter: 'highpass', freq: 2200, gain: 0.08 * v, grain: 45, attack: 0.02, dest: d });
      c.noise(t, 0.7, { color: 'brown', filter: 'lowpass', freq: 700, freqEnd: 300, gain: 0.12 * v, attack: 0.05, dest: d });
      break;
    }
    case 'heartbeat': {
      const d = dry(0);
      thud(c, t, 58, 0.2 * v, d, 0.16);
      thud(c, t + 0.2, 52, 0.15 * v, d, 0.18);
      break;
    }
    case 'calm': {
      const d = dry(0.6);
      [72, 76, 79].forEach((m, i) => c.pluck(t + i * 0.09, mtof(m) * p, 0.06 * v, d, 0.4, 1.4));
      break;
    }
    case 'rise': {
      const d = dry(0.6);
      c.noise(t, 1.1, { color: 'brown', filter: 'lowpass', freq: 500, freqEnd: 1400, gain: 0.12 * v, grain: 20, attack: 0.5, dest: d });
      c.tone(t, mtof(38) * p, 1.4, { type: 'sawtooth', gain: 0.05 * v, attack: 0.6, lp: 500, dest: d });
      c.tone(t, mtof(39) * p, 1.4, { type: 'sawtooth', gain: 0.04 * v, attack: 0.6, lp: 500, dest: d });
      break;
    }
    case 'parley': {
      const d = dry(0.4);
      thud(c, t, 110 * p, 0.12 * v, d, 0.2);
      c.tone(t + 0.05, mtof(55) * p, 0.6, { type: 'triangle', gain: 0.05 * v, attack: 0.02, lp: 1200, dest: d });
      break;
    }
    // ── Fähigkeiten ──
    case 'ab_shout': {
      const d = dry(0.5);
      playVoice(c, t, 0.75 * p, 2, 0.45 * v, d);
      growlTone(c, t, 120 * p, 0.6, 0.12 * v, d);
      c.noise(t + 0.05, 0.9, { filter: 'lowpass', freq: 900, freqEnd: 200, gain: 0.18 * v, attack: 0.01, dest: d });
      thud(c, t + 0.02, 60, 0.22 * v, d, 0.5);
      break;
    }
    case 'ab_aura': {
      const d = dry(0.6);
      [43, 50, 55].forEach((m) => c.tone(t, mtof(m) * p, 1.6, { type: 'triangle', gain: 0.05 * v, attack: 0.2, lp: 900, dest: d }));
      c.bell(t + 0.15, mtof(79) * p, 1.6, 0.05 * v, d, CHIME_PARTIALS);
      break;
    }
    case 'ab_dust': {
      const d = dry(0.2);
      whoosh(c, t, 0.5, 300, 1600, 0.16 * v, d);
      c.noise(t, 0.6, { color: 'brown', filter: 'lowpass', freq: 600, gain: 0.14 * v, grain: 25, attack: 0.05, dest: d });
      break;
    }
    case 'ab_orb': {
      const d = dry(0.9);
      c.bell(t, mtof(88) * p, 1.8, 0.06 * v, d, CHIME_PARTIALS);
      c.tone(t + 0.1, mtof(76) * p, 1.6, { gain: 0.04 * v, attack: 0.4, vib: [12, 5], dest: d });
      break;
    }
    case 'ab_sparks': {
      const d = dry(0.25);
      c.noise(t, 0.7, { filter: 'highpass', freq: 2600, gain: 0.14 * v, grain: 70, attack: 0.01, dest: d });
      c.noise(t, 0.55, { filter: 'bandpass', freq: 900, freqEnd: 300, q: 0.8, gain: 0.16 * v, attack: 0.02, dest: d });
      thud(c, t, 120, 0.1 * v, d, 0.2);
      break;
    }
    case 'ab_mist': {
      const d = dry(0.9);
      whoosh(c, t, 0.6, 1800, 500, 0.12 * v, d);
      [84, 88, 91].forEach((m, i) => c.tone(t + 0.15 + i * 0.07, mtof(m) * p, 0.7, { gain: 0.025 * v, attack: 0.05, dest: d }));
      break;
    }
    case 'ab_shadow': {
      const d = dry(0.6);
      whoosh(c, t, 0.8, 900, 200, 0.12 * v, d);
      c.tone(t, mtof(41) * p, 1.2, { type: 'triangle', freqEnd: mtof(36) * p, gain: 0.06 * v, attack: 0.2, lp: 600, dest: d });
      break;
    }
    case 'ab_throw': {
      whoosh(c, t, 0.22, 600, 2200, 0.12 * v, dry(0.05));
      break;
    }
    case 'ab_clack': {
      const d = dry(0.5);
      knock(c, t, 0.3 * v, d);
      knock(c, t + rand(0.1, 0.16), 0.16 * v, d);
      knock(c, t + rand(0.22, 0.3), 0.07 * v, d);
      break;
    }
    case 'ab_smoke': {
      const d = dry(0.3);
      thud(c, t, 140 * p, 0.2 * v, d, 0.12);
      c.noise(t + 0.03, 1.4, { filter: 'lowpass', freq: 2600, freqEnd: 500, gain: 0.14 * v, attack: 0.02, dest: d });
      break;
    }
    case 'ab_holy': {
      const d = dry(1.0);
      choir(c, t, [mtof(62) * p, mtof(66) * p, mtof(69) * p, mtof(74) * p], 1.8, 0.05 * v, d, 0.25);
      c.bell(t, mtof(86) * p, 2.2, 0.05 * v, d, CHIME_PARTIALS);
      break;
    }
    case 'ab_dome': {
      const d = dry(1.0);
      c.bell(t, mtof(67) * p, 3, 0.07 * v, d, BELL_PARTIALS);
      choir(c, t + 0.1, [mtof(55) * p, mtof(62) * p, mtof(67) * p], 2.2, 0.04 * v, d, 0.5);
      break;
    }
    case 'ab_trail': {
      const d = dry(0.8);
      [69, 73, 76, 81, 85].forEach((m, i) => c.pluck(t + i * 0.07, mtof(m) * p, 0.07 * v, d, 0.7, 1.2));
      break;
    }
    case 'ab_soothe': {
      const d = dry(0.8);
      [67, 71, 74, 79].forEach((m, i) => c.tone(t + i * 0.22, mtof(m) * p, 0.7, { gain: 0.05 * v, attack: 0.08, vib: [14, 5], dest: d }));
      c.noise(t, 1.2, { filter: 'bandpass', freq: 900, q: 1, gain: 0.03 * v, attack: 0.5, dest: d });
      break;
    }
    case 'ab_song': {
      const d = dry(0.6);
      [64, 67, 71, 69, 67, 72].forEach((m, i) => c.pluck(t + i * 0.16, mtof(m) * p, 0.1 * v, d, 0.55, 1.6));
      c.pluck(t, mtof(52) * p, 0.08 * v, d, 0.4, 2.4);
      break;
    }
    case 'ab_inspire': {
      const d = dry(0.6);
      [60, 64, 67, 72, 76].forEach((m, i) => c.pluck(t + i * 0.06, mtof(m) * p, 0.09 * v, d, 0.65, 1.3));
      c.bell(t + 0.32, mtof(84) * p, 1.2, 0.04 * v, d, CHIME_PARTIALS);
      break;
    }
    case 'ab_echo': {
      const d = dry(0.9);
      for (let i = 0; i < 4; i++) c.pluck(t + i * 0.26, mtof(71) * p, 0.09 * v * Math.pow(0.6, i), d, 0.6, 1.0);
      break;
    }
    case 'ab_shimmer': {
      const d = dry(0.8);
      for (let i = 0; i < 6; i++) c.tone(t + i * 0.05, rand(2400, 3600) * p, 0.4, { gain: 0.015 * v, attack: 0.04, dest: d });
      whoosh(c, t, 0.7, 2600, 900, 0.05 * v, d);
      break;
    }
    case 'ab_splash': {
      const d = dry(0.5);
      c.noise(t, 0.35, { filter: 'lowpass', freq: 4500, freqEnd: 900, gain: 0.16 * v, attack: 0.004, dest: d });
      clink(c, t, 2200 * p, 0.05 * v, d, 0.3);
      break;
    }
    case 'ab_bait': {
      thud(c, t, 120 * p, 0.2 * v, dry(0.1), 0.15);
      c.noise(t, 0.12, { filter: 'lowpass', freq: 1200, gain: 0.08 * v, attack: 0.002, dest: dry(0.1) });
      break;
    }
    case 'ab_end': {
      c.tone(t, mtof(76) * p, 0.4, { gain: 0.025 * v, freqEnd: mtof(71) * p, attack: 0.02, dest: dry(0.5) });
      break;
    }
    default: {
      const never: never = id;
      void never;
    }
  }
}

// ───────────────────────────── Öffentliche Klasse ─────────────────────────────

export class AudioEngine {
  private core: Core | null = null;
  private amb: Ambience | null = null;
  private voices: MusicVoice[] = [];
  private mood: MusicMood = 'none';
  private ambState: AmbienceState | null = null;
  private vols = { master: 0.8, music: 0.6, ambient: 0.7, effects: 0.8 };
  private timer: ReturnType<typeof setInterval> | null = null;
  private suspended = false;
  private lastAmb = -1;
  private lastPlay = new Map<string, number>();
  private voiceUntil = 0;
  private errorLogged = false;

  /** true, sobald der AudioContext existiert */
  get ready(): boolean {
    return this.core !== null;
  }

  /** Bei der ersten Nutzergeste aufrufen; idempotent. */
  init(): void {
    if (this.core) {
      if (!this.suspended && this.core.ctx.state !== 'running') void this.core.ctx.resume().catch(() => undefined);
      return;
    }
    if (typeof window === 'undefined') return;
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    try {
      this.core = new Core(ctx);
      this.amb = new Ambience(this.core);
    } catch (e) {
      this.core = null;
      this.amb = null;
      console.warn('[audio] Initialisierung fehlgeschlagen', e);
      void ctx.close().catch(() => undefined);
      return;
    }
    this.applyVolumes(0.01);
    if (this.ambState) this.amb.set(this.ambState);
    if (this.mood !== 'none') this.voices.push(new MusicVoice(this.core, this.mood, ctx.currentTime + 0.3));
    if (this.suspended) void ctx.suspend().catch(() => undefined);
    else if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    this.timer = setInterval(() => this.tick(), 100);
  }

  /** Lautstärken 0..1 (weiche Rampen). */
  setVolumes(v: { master: number; music: number; ambient: number; effects: number }): void {
    this.vols = {
      master: clamp01(v.master),
      music: clamp01(v.music),
      ambient: clamp01(v.ambient),
      effects: clamp01(v.effects),
    };
    this.applyVolumes(0.08);
  }

  private applyVolumes(tc: number): void {
    const c = this.core;
    if (!c) return;
    const now = c.now;
    const curve = (x: number): number => x * x;
    const set = (p: AudioParam, x: number): void => {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(fin(x), now, tc);
    };
    set(c.master.gain, curve(this.vols.master) * 0.95);
    const m = curve(this.vols.music) * 0.7;
    const a = curve(this.vols.ambient) * 0.9;
    const f = curve(this.vols.effects);
    set(c.buses.music.gain, m);
    set(c.sends.music.gain, m);
    set(c.buses.amb.gain, a);
    set(c.sends.amb.gain, a);
    set(c.buses.fx.gain, f);
    set(c.sends.fx.gain, f);
  }

  private canPlay(key: string, minGap: number): boolean {
    const c = this.core;
    if (!c || this.suspended || c.ctx.state !== 'running') return false;
    const now = c.now;
    const last = this.lastPlay.get(key);
    if (last !== undefined && now - last < minGap) return false;
    this.lastPlay.set(key, now);
    return true;
  }

  private safe(fn: () => void): void {
    try {
      fn();
    } catch (e) {
      if (!this.errorLogged) {
        this.errorLogged = true;
        console.warn('[audio]', e);
      }
    }
  }

  play(id: SfxId, opts?: { volume?: number; pitch?: number }): void {
    if (!this.canPlay(id, 0.03)) return;
    const c = this.core!;
    const v = clamp(opts?.volume ?? 1, 0, 2);
    const p = clamp(fin(opts?.pitch ?? 1, 1) * vary(id === 'bell' ? 0 : 35), 0.25, 4);
    this.safe(() => playSfx(c, id, c.now + 0.005, v, p));
  }

  /**
   * Laut einer Kreatur bzw. Klang einer Fähigkeit (A). volume 0..2 (Entfernung rechnet der Aufrufer ein),
   * pan −1..1 (links/rechts relativ zur Kamera).
   */
  creatureSfx(id: CreatureSfxId, opts?: { volume?: number; pitch?: number; pan?: number }): void {
    const v = clamp(opts?.volume ?? 1, 0, 2);
    if (v < 0.02 || !this.canPlay(`cr:${id}`, id === 'heartbeat' ? 0.3 : 0.06)) return;
    const c = this.core!;
    const p = clamp(fin(opts?.pitch ?? 1, 1) * vary(25), 0.25, 4);
    const pan = clamp(fin(opts?.pan ?? 0, 0), -1, 1);
    this.safe(() => playCreatureSfx(c, id, c.now + 0.005, v, p, pan));
  }

  footstep(surface: Surface, running: boolean): void {
    if (!this.canPlay('step', 0.08)) return;
    const c = this.core!;
    this.safe(() => playFootstep(c, surface, running, c.now + 0.003, 1));
  }

  /** Dezentes „Murmeln“ (pitch ~0.5..1.5, z. B. NpcDef.voice). */
  voice(pitch: number, syllables: number): void {
    const c = this.core;
    if (!c || this.suspended || c.ctx.state !== 'running') return;
    if (c.now < this.voiceUntil - 0.08) return;
    this.safe(() => {
      const t = c.now + 0.01;
      const dur = playVoice(c, t, fin(pitch, 1), fin(syllables, 4), 0.2, c.route('fx', 0.08));
      this.voiceUntil = t + dur;
    });
  }

  setAmbience(s: AmbienceState): void {
    this.ambState = s;
    if (this.amb) this.amb.set(s);
  }

  setMusic(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    const c = this.core;
    if (!c) return;
    const now = c.now;
    for (const v of this.voices) if (v.stopAt === Infinity) v.fadeOut(now);
    if (mood !== 'none') this.voices.push(new MusicVoice(c, mood, now + 0.8));
  }

  update(dt: number): void {
    void dt;
    if (!this.core) return;
    this.tick();
  }

  private tick(): void {
    const c = this.core;
    if (!c || this.suspended || c.ctx.state !== 'running') return;
    const now = c.now;
    this.safe(() => {
      let expired = false;
      for (const v of this.voices) {
        v.schedule(now + 0.6);
        if (now > v.stopAt) expired = true;
      }
      if (expired) {
        this.voices = this.voices.filter((v) => {
          if (now > v.stopAt) {
            v.dispose();
            return false;
          }
          return true;
        });
      }
      if (this.amb && now - this.lastAmb >= 0.1) {
        this.lastAmb = now;
        this.amb.tick(now);
      }
    });
  }

  // ── Wetter & Tierleben (L) ──
  private wx: WeatherSound | null = null;

  /** Wetterklang (Regen, Böen, drinnen gedämpft). Jedes Bild oder alle paar Bilder aufrufen. */
  setWeather(s: WeatherAudioState): void {
    const c = this.core;
    if (!c || this.suspended || c.ctx.state !== 'running') return;
    this.safe(() => {
      if (!this.wx) this.wx = new WeatherSound(c);
      this.wx.set(s);
      this.wx.tick();
    });
  }

  /** Donnergrollen; distance in m (nah = Knall), intensity 0..1, pan −1..1, muffled = drinnen */
  thunder(distance: number, intensity = 1, pan = 0, muffled = false): void {
    if (!this.canPlay('thunder', 0.4)) return;
    const c = this.core!;
    this.safe(() => playThunder(c, c.now + 0.01, Math.max(0, fin(distance, 1000)), clamp(fin(intensity, 1), 0, 1.5), clamp(fin(pan, 0), -1, 1), muffled));
  }

  /** Tierlaut der Umgebung (Hund, Huhn, Hahn, Krähe, Greifvogel, Schwarm, Fledermaus, Fisch, Singvogel) */
  critter(id: CritterSfxId, opts?: { volume?: number; pan?: number; distance?: number }): void {
    const v = clamp(fin(opts?.volume ?? 1, 1), 0, 2);
    if (v < 0.02 || !this.canPlay(`critter:${id}`, id === 'flock' ? 0.5 : 0.25)) return;
    const c = this.core!;
    this.safe(() => playCritter(c, id, c.now + 0.01, v, clamp(fin(opts?.pan ?? 0, 0), -1, 1), Math.max(0, fin(opts?.distance ?? 0, 0))));
  }

  /** z. B. im Pausemenü oder bei verstecktem Tab */
  suspend(): void {
    this.suspended = true;
    if (this.core) void this.core.ctx.suspend().catch(() => undefined);
  }

  resume(): void {
    this.suspended = false;
    if (this.core) void this.core.ctx.resume().catch(() => undefined);
  }
}

// ───────────────────────────── Wetter & Tierleben (L, additiv) ─────────────────────────────

/** Tierlaute der lebendigen Welt (harmlose Fauna) */
export type CritterSfxId = 'dog' | 'hen' | 'rooster' | 'crow' | 'raptor' | 'flock' | 'bat' | 'fish' | 'songbird';
export const CRITTER_SFX_IDS: readonly CritterSfxId[] = ['dog', 'hen', 'rooster', 'crow', 'raptor', 'flock', 'bat', 'fish', 'songbird'];

/** Wetterklang: Regen (Rauschen + Tropfen), Wind in Böen; drinnen gedämpft (Regen aufs Dach) */
export interface WeatherAudioState {
  rain: number;
  wind: number;
  gust: number;
  storm: number;
  /** drinnen: Regen dumpf aufs Dach, Wind leise */
  interior: boolean;
  /** Dungeon/Stollen: gar kein Wetter hörbar */
  underground?: boolean;
}

class WeatherSound {
  private c: Core;
  private out: GainNode;
  private lp: BiquadFilterNode;
  private hissG: GainNode;
  private heavyG: GainNode;
  private windG: GainNode;
  private windF: BiquadFilterNode;
  private s: WeatherAudioState = { rain: 0, wind: 0, gust: 0, storm: 0, interior: false };
  private lastTick = 0;
  private params = new Map<AudioParam, number>();

  constructor(c: Core) {
    this.c = c;
    const ctx = c.ctx;
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 9000;
    this.out = ctx.createGain();
    this.out.gain.value = 1;
    this.out.connect(this.lp).connect(c.buses.amb);
    const src = (buf: AudioBuffer): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(0, rand(0, 2));
      return s;
    };
    const chain = (s: AudioNode, type: BiquadFilterType, f: number, q: number): [GainNode, BiquadFilterNode] => {
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(fl).connect(g).connect(this.out);
      return [g, fl];
    };
    const white = src(c.white);
    const brown = src(c.brown);
    const brown2 = src(c.brown);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 500;
    white.connect(hp);
    [this.hissG] = chain(hp, 'lowpass', 5200, 0.5);
    [this.heavyG] = chain(brown, 'lowpass', 650, 0.6);
    [this.windG, this.windF] = chain(brown2, 'bandpass', 380, 0.8);
  }

  private ramp(p: AudioParam, v: number, tc: number): void {
    v = fin(v, 0);
    const last = this.params.get(p);
    if (last !== undefined && Math.abs(last - v) < Math.max(0.001, Math.abs(v) * 0.03)) return;
    this.params.set(p, v);
    p.setTargetAtTime(v, this.c.now, tc);
  }

  set(s: WeatherAudioState): void {
    this.s = {
      rain: clamp01(s.rain),
      wind: clamp01(s.wind),
      gust: clamp01(s.gust),
      storm: clamp01(s.storm),
      interior: !!s.interior,
      underground: !!s.underground,
    };
    const st = this.s;
    const out = st.underground ? 0 : st.interior ? 0.55 : 1;
    this.ramp(this.out.gain, out, 0.5);
    this.ramp(this.lp.frequency, st.interior ? 520 : 9000, 0.4);
    const r = st.rain;
    this.ramp(this.hissG.gain, 0.11 * Math.pow(r, 1.1), 0.8);
    this.ramp(this.heavyG.gain, 0.22 * r * r + 0.06 * st.storm, 0.8);
    const w = smooth01((st.wind - 0.3) / 0.7);
    this.ramp(this.windG.gain, (st.interior ? 0.25 : 1) * w * (0.05 + 0.16 * st.gust * st.gust), 0.35);
    this.ramp(this.windF.frequency, 260 + 700 * st.gust + 200 * st.storm, 0.4);
  }

  /** Einzelne Tropfen (Prasseln) – vom Aufrufer bei jedem setWeather() angestoßen, intern gedrosselt */
  tick(): void {
    const c = this.c;
    const now = c.now;
    if (now - this.lastTick < 0.1) return;
    const span = Math.min(0.3, now - this.lastTick);
    this.lastTick = now;
    const st = this.s;
    if (st.underground || st.rain < 0.05) return;
    const n = Math.round(span * (8 + 60 * st.rain) * (st.interior ? 0.5 : 1) * rand(0.6, 1.4));
    for (let i = 0; i < n; i++) {
      const t = now + 0.02 + Math.random() * span;
      const f = st.interior ? rand(500, 1400) : rand(1800, 5200);
      // Panner aus dem Vorrat statt eines neuen Knotens je Tropfen
      const pan = c.pannerTo(this.out, rand(-0.9, 0.9));
      c.tone(t, f, 0.012, { freqEnd: f * rand(0.6, 0.9), glide: 0.01, gain: rand(0.004, 0.014) * (0.5 + st.rain), attack: 0.001, dest: pan });
    }
  }
}

function smooth01(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

/** Donner: naher Knall + langes Grollen; fern nur tiefes Rollen */
function playThunder(c: Core, t: number, distance: number, intensity: number, pan: number, muffled: boolean): void {
  const near = clamp01(1 - distance / 1800);
  const v = clamp(intensity, 0, 1.5);
  const dest = c.route('amb', 0.9, pan * 0.6);
  const lp = c.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = muffled ? 260 : 500 + 2500 * near * near;
  lp.connect(dest);
  if (near > 0.45 && !muffled) {
    c.noise(t, 0.35, { filter: 'highpass', freq: 900, gain: 0.32 * v * near, attack: 0.003, dest: lp });
    c.noise(t + 0.02, 0.7, { color: 'brown', filter: 'lowpass', freq: 900, gain: 0.5 * v * near, attack: 0.004, dest: lp });
  }
  const dur = 2.6 + 3.2 * (1 - near) + rand(0, 1.2);
  const parts = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < parts; i++) {
    const tt = t + (near > 0.45 ? 0.15 : 0) + i * (dur / parts) * rand(0.5, 0.9);
    c.noise(tt, dur * rand(0.45, 0.8), { color: 'brown', filter: 'lowpass', freq: rand(140, 320), freqEnd: rand(60, 110), q: 0.7, gain: (0.42 - i * 0.05) * v * (0.5 + 0.5 * near), attack: rand(0.08, 0.35), grain: 14, dest: lp });
  }
  c.tone(t + 0.05, rand(38, 48), dur * 0.8, { type: 'sine', gain: 0.18 * v * (0.4 + 0.6 * near), attack: 0.2, dest: lp });
}

function playCritter(c: Core, id: CritterSfxId, t: number, v: number, pan: number, dist: number): void {
  // Entfernung: leiser und dumpfer
  const lpF = clamp(14000 / (1 + dist * 0.06), 900, 14000);
  const lp = c.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = lpF;
  const g = v / (1 + dist * 0.04);
  lp.connect(c.route('amb', 0.25 + Math.min(0.6, dist * 0.01), pan));
  switch (id) {
    case 'dog': {
      const n = 1 + Math.floor(Math.random() * 3);
      const f = rand(300, 420);
      for (let i = 0; i < n; i++) {
        const tt = t + i * rand(0.28, 0.42);
        c.tone(tt, f * 1.3, 0.13, { type: 'sawtooth', freqEnd: f * 0.75, glide: 0.1, gain: 0.05 * g, attack: 0.008, lp: 1500, dest: lp });
        c.noise(tt, 0.1, { filter: 'bandpass', freq: 900, q: 1.2, gain: 0.05 * g, attack: 0.005, dest: lp });
      }
      break;
    }
    case 'hen': {
      const n = 2 + Math.floor(Math.random() * 4);
      const f = rand(520, 700);
      for (let i = 0; i < n; i++) {
        const last = i === n - 1 && Math.random() < 0.5;
        c.tone(t + i * rand(0.16, 0.24), f * (last ? 1.4 : 1), last ? 0.32 : 0.07, { type: 'square', freqEnd: f * (last ? 1.1 : 0.85), gain: 0.018 * g, attack: 0.006, lp: 1800, vib: last ? [40, 9] : undefined, dest: lp });
      }
      break;
    }
    case 'rooster': {
      const f = rand(560, 640);
      const notes: [number, number, number][] = [[1, 0.12, 0], [1.35, 0.14, 0.16], [1.6, 0.42, 0.34], [1.2, 0.3, 0.8]];
      for (const [k, d, o] of notes) c.tone(t + o, f * k, d, { type: 'sawtooth', freqEnd: f * k * 0.92, gain: 0.03 * g, attack: 0.02, lp: 2400, vib: [25, 7], dest: lp });
      break;
    }
    case 'crow': {
      const n = 1 + Math.floor(Math.random() * 3);
      const f = rand(520, 680);
      for (let i = 0; i < n; i++) {
        const tt = t + i * rand(0.38, 0.55);
        c.tone(tt, f, 0.26, { type: 'sawtooth', freqEnd: f * 0.78, gain: 0.03 * g, attack: 0.015, lp: 1700, vib: [60, 32], dest: lp });
        c.noise(tt, 0.24, { filter: 'bandpass', freq: 1300, q: 2, gain: 0.03 * g, attack: 0.02, dest: lp });
      }
      break;
    }
    case 'raptor': {
      const f = rand(2500, 3000);
      c.tone(t, f, 0.75, { type: 'triangle', freqEnd: f * 0.72, glide: 0.7, gain: 0.03 * g, attack: 0.05, vib: [35, 11], dest: lp });
      if (Math.random() < 0.6) c.tone(t + 0.9, f * 0.96, 0.5, { type: 'triangle', freqEnd: f * 0.75, glide: 0.45, gain: 0.022 * g, attack: 0.04, vib: [35, 11], dest: lp });
      break;
    }
    case 'flock': {
      c.noise(t, 0.7, { filter: 'bandpass', freq: 1300, q: 0.8, gain: 0.07 * g, attack: 0.02, grain: 38, dest: lp });
      c.noise(t + 0.08, 0.5, { filter: 'bandpass', freq: 700, q: 0.8, gain: 0.05 * g, attack: 0.02, grain: 30, dest: lp });
      break;
    }
    case 'bat': {
      for (let i = 0; i < 3; i++) c.tone(t + i * 0.06, rand(6500, 8500), 0.02, { freqEnd: 5000, gain: 0.006 * g, attack: 0.002, dest: lp });
      break;
    }
    case 'fish': {
      c.noise(t, 0.18, { filter: 'highpass', freq: 1500, gain: 0.05 * g, attack: 0.003, dest: lp });
      const f = rand(380, 600);
      c.tone(t + 0.01, f, 0.08, { freqEnd: f * 2.2, glide: 0.06, gain: 0.04 * g, attack: 0.003, dest: lp });
      c.noise(t + 0.25, 0.12, { filter: 'bandpass', freq: 2200, gain: 0.02 * g, attack: 0.004, dest: lp });
      break;
    }
    case 'songbird': {
      const base = rand(3000, 4500);
      const n = 3 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) c.tone(t + i * rand(0.08, 0.12), base * rand(0.9, 1.1), 0.06, { freqEnd: base * rand(0.7, 1.3), glide: 0.05, gain: 0.025 * g, attack: 0.006, dest: lp });
      break;
    }
  }
}
