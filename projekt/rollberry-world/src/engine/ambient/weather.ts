/**
 * Wetter als deterministische Funktion von Spieltag und -uhrzeit (ohne three.js, in Node testbar).
 *
 * Grundidee: Langsames 1D-Rauschen über die absolute Spielzeit liefert „Feuchte“ (Bewölkung → Niesel → Regen)
 * und „Labilität“ (Gewitter). Morgennebel hängt am Tag (Hash) und an der Uhrzeit. Dadurch sind Übergänge
 * von selbst weich, ein Spielstand zeigt nach dem Laden dasselbe Wetter, und es gibt keinen Zufall pro Bild.
 * Gespeichert werden muss nur ein optional erzwungenes Wetter (`WeatherSave`).
 *
 * Zeitbasis: 1 Spielminute = 1 Sekunde Echtzeit (CONFIG.time.gameMinutesPerSecond = 1), ein Tag ≈ 24 Minuten.
 */
import { clamp01, fbm1, hashU, lerp, smoothstep } from './random';

export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'storm';

export const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'cloudy', 'fog', 'drizzle', 'rain', 'storm'];

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: 'Klar',
  cloudy: 'Bewölkt',
  fog: 'Nebel',
  drizzle: 'Nieselregen',
  rain: 'Regen',
  storm: 'Gewitter',
};

/** Alle Werte 0..1, sofern nicht anders angegeben. */
export interface WeatherState {
  /** vorherrschende Wetterlage */
  kind: WeatherKind;
  label: string;
  /** Wolkendecke (dämpft Sonne, graut Himmel/Nebel) */
  cloudiness: number;
  /** zusätzlicher Bodennebel (verkürzt Nebelweite) */
  fog: number;
  /** Niederschlagsstärke (Partikeldichte, Regenklang) */
  rain: number;
  /** Gewitterstärke (Blitzhäufigkeit, Donner, Böen) */
  storm: number;
  /** Nässe des Bodens/der Dächer – folgt dem Regen verzögert und trocknet langsam */
  wetness: number;
  /** Windstärke inkl. Böe */
  windStrength: number;
  /** aktuelle Böe (schnell veränderlich, aber deterministisch aus der Spielzeit) */
  gust: number;
  /** Richtung, in die der Wind weht (Bogenmaß um Y wie `rotation.y`: (sin, cos) in XZ) */
  windDir: number;
  /** Helligkeit eines Blitzes (nur Laufzeit, nicht deterministisch gespeichert) */
  lightningFlash: number;
  /** Kühle/Feuchte für Atemwölkchen (0 = warm) – ohne Tageszeit; Nacht kommt beim Aufrufer hinzu */
  chill: number;
}

export interface WeatherEvent {
  kind: 'lightning' | 'thunder';
  /** Entfernung des Einschlags in Metern */
  distance: number;
  /** Richtung (Bogenmaß um Y) vom Betrachter aus */
  bearing: number;
  /** 0..1 Stärke (nah = stark) */
  intensity: number;
}

export interface WeatherSave {
  v: 1;
  seed: number;
  /** erzwungenes Wetter (Debug, Ereignis, Skript): absolute Spielminuten */
  force?: { kind: WeatherKind; from: number; until: number };
}

/** Absolute Spielminute (Tag 1, 0:00 = 0) */
export function absMinute(day: number, minute: number): number {
  return (day - 1) * 1440 + minute;
}

/** Stabiler Wettersamen aus der Spielstand-ID */
export function weatherSeed(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 100000;
}

// ───────────────────────────── natürliche Wetterkurven ─────────────────────────────

interface Raw {
  cloud: number;
  rain: number;
  storm: number;
  fog: number;
  wind: number;
}

/** Feuchte (0..1, Mittel ~0,5) zur absoluten Spielminute */
function humidityAt(T: number, seed: number): number {
  const h = T / 60;
  let H = fbm1(h / 11, seed + 11, 3);
  // ein ruhiger, freundlicher erster Tag (Neues Spiel startet 9:30)
  if (T < 1440) H = lerp(H, Math.min(H, 0.42), 1 - smoothstep(15 * 60, 19 * 60, T));
  return H;
}

function rawAt(T: number, seed: number): Raw {
  const h = T / 60;
  const H = humidityAt(T, seed);
  const S = fbm1(h / 4, seed + 23, 2);
  const hour = (((T % 1440) + 1440) % 1440) / 60;
  const day = Math.floor(T / 1440) + 1;
  const cloud = smoothstep(0.44, 0.64, H);
  const rain = smoothstep(0.61, 0.76, H);
  // Gewitter: sehr feucht + labil, nachmittags/abends etwas wahrscheinlicher
  const afternoon = smoothstep(12, 15, hour) * (1 - smoothstep(21, 23, hour));
  const storm = smoothstep(0.68, 0.76, H) * smoothstep(0.66 - 0.05 * afternoon, 0.75 - 0.05 * afternoon, S);
  // Morgennebel: etwa jeder dritte Tag, 4–10 Uhr, bei wenig Wind; dazu Dunst bei Niesel
  const fogDay = smoothstep(0.62, 0.8, hashU(day, seed + 31));
  const morning = smoothstep(3.5, 5.5, hour) * (1 - smoothstep(8.5, 10.5, hour));
  const windBase = fbm1(h / 7, seed + 41, 2);
  const calm = 1 - smoothstep(0.45, 0.7, windBase);
  const drizzleHaze = rain * (1 - rain) * 1.2;
  const fog = clamp01(Math.max(fogDay * morning * (0.55 + 0.45 * calm), drizzleHaze * 0.5, 0.15 * cloud * morning));
  const wind = clamp01(0.12 + 0.55 * smoothstep(0.3, 0.75, windBase) + 0.2 * rain + 0.35 * storm);
  return { cloud, rain, storm, fog, wind };
}

const PRESETS: Record<WeatherKind, Raw> = {
  clear: { cloud: 0.05, rain: 0, storm: 0, fog: 0, wind: 0.3 },
  cloudy: { cloud: 0.8, rain: 0, storm: 0, fog: 0.05, wind: 0.45 },
  fog: { cloud: 0.55, rain: 0, storm: 0, fog: 1, wind: 0.1 },
  drizzle: { cloud: 0.9, rain: 0.3, storm: 0, fog: 0.3, wind: 0.4 },
  rain: { cloud: 1, rain: 0.85, storm: 0, fog: 0.2, wind: 0.6 },
  storm: { cloud: 1, rain: 1, storm: 1, fog: 0.15, wind: 0.9 },
};

function blendRaw(a: Raw, b: Raw, t: number): Raw {
  return {
    cloud: lerp(a.cloud, b.cloud, t),
    rain: lerp(a.rain, b.rain, t),
    storm: lerp(a.storm, b.storm, t),
    fog: lerp(a.fog, b.fog, t),
    wind: lerp(a.wind, b.wind, t),
  };
}

/** Übergangsdauer eines erzwungenen Wetters (Spielminuten) */
const FORCE_FADE = 25;

function rawWithForce(T: number, seed: number, force: WeatherSave['force']): Raw {
  const r = rawAt(T, seed);
  if (!force) return r;
  const k = smoothstep(force.from, force.from + FORCE_FADE, T) * (1 - smoothstep(force.until - FORCE_FADE, force.until, T));
  return k > 0 ? blendRaw(r, PRESETS[force.kind], k) : r;
}

export function classify(r: { cloud: number; rain: number; storm: number; fog: number }): WeatherKind {
  if (r.storm > 0.45) return 'storm';
  if (r.rain > 0.45) return 'rain';
  if (r.rain > 0.08) return 'drizzle';
  if (r.fog > 0.42) return 'fog';
  if (r.cloud > 0.55) return 'cloudy';
  return 'clear';
}

/**
 * Wetter zu einem Zeitpunkt (rein, deterministisch). `lightningFlash` ist hier immer 0 –
 * Blitze liefert `WeatherSystem.update`.
 */
export function weatherAt(day: number, minute: number, seed = 0, force?: WeatherSave['force']): WeatherState {
  const T = absMinute(day, minute);
  const r = rawWithForce(T, seed, force);
  // Nässe: Regen der letzten ~3 Stunden mit Abtrocknung (Zeitkonstante ~70 min, bei Sonne schneller)
  let wet = r.rain;
  for (let k = 1; k <= 12; k++) {
    const dtm = k * 15;
    const past = rawWithForce(T - dtm, seed, force);
    const dry = 70 * (1 + 0.6 * past.cloud);
    wet = Math.max(wet, smoothstep(0.05, 0.6, past.rain) * Math.exp(-dtm / dry));
  }
  wet = clamp01(Math.max(wet * 1.05, smoothstep(0.05, 0.5, r.rain)));
  const gustN = fbm1(T * 0.28, seed + 53, 2);
  const gust = smoothstep(0.5, 0.85, gustN) * (0.4 + 0.6 * r.wind);
  const windStrength = clamp01(r.wind * 0.75 + gust * 0.45);
  const windDir = (fbm1(T / 60 / 18, seed + 61, 2) - 0.5) * Math.PI * 3 + 0.96;
  const kind = classify(r);
  return {
    kind,
    label: WEATHER_LABEL[kind],
    cloudiness: clamp01(r.cloud),
    fog: clamp01(r.fog),
    rain: clamp01(r.rain),
    storm: clamp01(r.storm),
    wetness: wet,
    windStrength,
    gust,
    windDir,
    lightningFlash: 0,
    chill: clamp01(0.25 * r.cloud + 0.45 * r.rain + 0.5 * r.fog + 0.2 * r.wind),
  };
}

// ───────────────────────────── Laufzeit: Blitze, Donner, Erzwingen ─────────────────────────────

interface Flash {
  /** Echtzeit-Sekunden seit dem Einschlag */
  age: number;
  power: number;
  /** Donner noch ausstehend: Restzeit in Sekunden */
  thunderIn: number;
  distance: number;
  bearing: number;
}

/** Wahrscheinlichkeit eines Einschlags je Spielminute bei voller Gewitterstärke */
const STRIKE_RATE = 0.2;
/** Schallgeschwindigkeit (m/s) – Donner kommt in Echtzeit verzögert */
const SOUND_SPEED = 343;

/**
 * Laufzeit-Wetter: wertet `weatherAt` aus, erzeugt Blitze/Donner deterministisch je Spielminute,
 * hält das optionale erzwungene Wetter (speicherbar).
 */
export class WeatherSystem {
  seed: number;
  /** Stärke der Blitz-Aufhellung (Einstellung „Blitze abschwächen“: 0,2; Donner bleibt) */
  flashScale = 1;
  private forced: WeatherSave['force'];
  private lastT: number | null = null;
  private flashes: Flash[] = [];
  private cur: WeatherState;

  constructor(seed = 0) {
    this.seed = seed;
    this.cur = weatherAt(1, 600, seed);
  }

  /** Reiner Blick in die Zukunft/Vergangenheit (z. B. Wettervorhersage im Dialog) */
  stateAt(day: number, minute: number): WeatherState {
    return weatherAt(day, minute, this.seed, this.forced);
  }

  /** zuletzt berechneter Zustand */
  get state(): WeatherState {
    return this.cur;
  }

  /**
   * Erzwingt eine Wetterlage für `minutes` Spielminuten ab (day, minute) – mit weichem Übergang.
   * `null` hebt das Erzwingen auf (weicher Rückweg zur natürlichen Kurve).
   */
  force(kind: WeatherKind | null, day: number, minute: number, minutes = 180): void {
    const T = absMinute(day, minute);
    if (kind === null) {
      if (this.forced && this.forced.until > T + FORCE_FADE) this.forced = { ...this.forced, until: T + FORCE_FADE };
      return;
    }
    // läuft bereits dasselbe Wetter, verlängern ohne neues Einblenden
    const from = this.forced && this.forced.kind === kind && this.forced.until > T ? this.forced.from : T;
    this.forced = { kind, from, until: T + Math.max(FORCE_FADE * 2, minutes) };
  }

  /** Wechsel nach Schlaf/Laden: keine Blitze „nachholen“ */
  resetClock(): void {
    this.lastT = null;
    this.flashes.length = 0;
  }

  /**
   * Pro Bild aufrufen. `dt` = Echtzeit-Sekunden. Gibt Ereignisse zurück (Blitz sofort, Donner verzögert),
   * die der Aufrufer an Audio/Grafik weiterreicht. In Innenräumen weiter aufrufen (Donner hört man gedämpft).
   */
  update(dt: number, day: number, minute: number): WeatherEvent[] {
    const T = absMinute(day, minute);
    const w = weatherAt(day, minute, this.seed, this.forced);
    const events: WeatherEvent[] = [];
    if (this.forced && T > this.forced.until + 1) this.forced = undefined;
    const prev = this.lastT;
    this.lastT = T;
    // Einschläge: je ganzer Spielminute ein deterministischer Wurf (Zeitsprünge > 3 min werden übersprungen)
    if (prev !== null && T > prev && T - prev < 3) {
      for (let m = Math.floor(prev) + 1; m <= Math.floor(T); m++) {
        const st = rawWithForce(m, this.seed, this.forced).storm;
        if (st < 0.25) continue;
        if (hashU(m, this.seed + 71) >= STRIKE_RATE * st) continue;
        const near = hashU(m, this.seed + 73);
        const distance = 250 + 2600 * near * near;
        const bearing = hashU(m, this.seed + 79) * Math.PI * 2;
        const power = clamp01(1.15 - distance / 2900) * (0.6 + 0.4 * st);
        this.flashes.push({ age: 0, power, thunderIn: distance / SOUND_SPEED, distance, bearing });
        events.push({ kind: 'lightning', distance, bearing, intensity: power });
      }
    }
    let flash = 0;
    for (const f of this.flashes) {
      f.age += dt;
      // Doppelt flackernder Blitz: 0–0,08 s hell, kurze Pause, zweiter Puls, Nachglühen
      const a = f.age;
      const pulse = a < 0.07 ? 1 : a < 0.12 ? 0.25 : a < 0.2 ? 0.8 : Math.exp(-(a - 0.2) * 9) * 0.5;
      flash = Math.max(flash, pulse * f.power);
      if (f.thunderIn > 0) {
        f.thunderIn -= dt;
        if (f.thunderIn <= 0) events.push({ kind: 'thunder', distance: f.distance, bearing: f.bearing, intensity: clamp01(1.1 - f.distance / 3000) });
      }
    }
    this.flashes = this.flashes.filter((f) => f.thunderIn > 0 || f.age < 1.2);
    w.lightningFlash = clamp01(flash * this.flashScale);
    this.cur = w;
    return events;
  }

  save(): WeatherSave {
    return this.forced ? { v: 1, seed: this.seed, force: { ...this.forced } } : { v: 1, seed: this.seed };
  }

  load(s: WeatherSave | null | undefined): void {
    if (!s || s.v !== 1) return;
    if (Number.isFinite(s.seed)) this.seed = s.seed;
    this.forced = s.force && WEATHER_KINDS.includes(s.force.kind) && Number.isFinite(s.force.from) && Number.isFinite(s.force.until) ? { ...s.force } : undefined;
    this.resetClock();
  }
}
