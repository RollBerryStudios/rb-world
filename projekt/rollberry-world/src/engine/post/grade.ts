/**
 * Farbabstimmung (Grading) je Tageszeit, Wetter und Innenraum (LOOK N2) – reine Logik ohne three.js.
 *
 * Eingänge schreiben andere Module in das gemeinsame Objekt `gradeInput` (keine zusätzliche Verdrahtung im Spiel):
 * - `SkySystem.update` die Sonnenhöhe (sin der Elevation) und ob Vormittag ist,
 * - `WeatherLook.apply` die Wetter-Empfehlungen (Sättigung, Kontrast, Vignette, Blitz).
 * `PostPipeline.render` liest sie und berechnet mit `gradeFor` die Werte des Abschluss-Durchgangs.
 *
 * Das Grading arbeitet im linearen Raum nach dem Tonemapping: Sättigung, Teiltonung (Schatten-/Lichterfarbe,
 * weich über die Helligkeit verblendet) und Kontrast. Ziel: warm und satt, aber nicht matschig – kühle Schatten
 * und warme Lichter in der goldenen Stunde, Abendrot mit violetten Schatten, eine blaue Stunde mit warmen
 * Fenstern, eine mondkühle Nacht mit warmem Laternenlicht und warme Innenräume.
 */
export interface GradeInput {
  /** sin(Sonnenhöhe), −1..1 (Außen); wird vom Himmel geschrieben */
  sunElev: number;
  /** Vormittag (Morgendämmerung etwas kühler/rosiger als der Abend) */
  morning: boolean;
  /** Wetter (Empfehlungen aus WeatherLook), 1 = unverändert */
  weatherSat: number;
  weatherContrast: number;
  weatherVignette: number;
  /** Blitz 0..1 */
  flash: number;
  /** Bedeckungsgrad 0..1 (dämpft die Tageszeit-Tönung) */
  overcast: number;
}

export const gradeInput: GradeInput = { sunElev: 0.6, morning: false, weatherSat: 1, weatherContrast: 1, weatherVignette: 0, flash: 0, overcast: 0 };

export interface Grade {
  saturation: number;
  contrast: number;
  /** Faktor auf dunkle Töne (linear RGB) */
  shadow: [number, number, number];
  /** Faktor auf helle Töne (linear RGB) */
  high: [number, number, number];
  vignette: number;
}

type Key = { e: number; sat: number; con: number; sh: [number, number, number]; hi: [number, number, number] };

/** Stützstellen über die Sonnenhöhe (Abend); dazwischen linear */
const KEYS_PM: Key[] = [
  // Nacht: Mondlicht kühl und etwas entsättigt, Laternen/Fenster bleiben warm
  { e: -0.3, sat: 0.94, con: 1.06, sh: [0.9, 0.97, 1.14], hi: [1.1, 0.98, 0.84] },
  // blaue Stunde: kräftiges Blau, warme Lichter
  { e: -0.09, sat: 1.06, con: 1.05, sh: [0.88, 0.96, 1.18], hi: [1.08, 0.98, 0.88] },
  // Abendrot: violette Schatten, orange Lichter
  { e: 0.0, sat: 1.08, con: 1.06, sh: [0.93, 0.92, 1.1], hi: [1.1, 0.97, 0.84] },
  // goldene Stunde: warm, kühle Schatten
  { e: 0.12, sat: 1.07, con: 1.05, sh: [0.95, 0.98, 1.08], hi: [1.07, 1.0, 0.9] },
  // Tag: leicht warm, natürliche Sättigung
  { e: 0.35, sat: 1.06, con: 1.05, sh: [0.97, 1.0, 1.04], hi: [1.02, 1.0, 0.97] },
];
const KEYS_AM: Key[] = KEYS_PM.map((k) =>
  k.e <= 0.05 && k.e > -0.2 ? { ...k, sh: [k.sh[0] * 0.98, k.sh[1], k.sh[2] * 1.02] as [number, number, number], hi: [k.hi[0] * 0.99, k.hi[1], k.hi[2] * 1.04] as [number, number, number] } : k,
);

// Innenräume: warm und hell genug – Schatten leicht warm angehoben statt abgedunkelt, sanfter Kontrast (die Räume
// sind ohnehin dunkel; mehr Kontrast drückte das Bild um ≈ 8 % gegenüber dem Stand vor der Verschönerung)
const INTERIOR: Key = { e: 0, sat: 1.04, con: 1.02, sh: [1.05, 1.0, 0.94], hi: [1.07, 1.0, 0.9] };
const OVERCAST: Key = { e: 0, sat: 1.0, con: 1.0, sh: [0.97, 0.99, 1.04], hi: [1.0, 1.0, 1.0] };

/** Zwischenwerte (wiederverwendet: keine Allokation je Bild) */
const _a: Key = { e: 0, sat: 1, con: 1, sh: [1, 1, 1], hi: [1, 1, 1] };

function lerpKey(a: Key, b: Key, t: number, out: Key): Key {
  out.sat = a.sat + (b.sat - a.sat) * t;
  out.con = a.con + (b.con - a.con) * t;
  for (let i = 0; i < 3; i++) {
    out.sh[i] = a.sh[i] + (b.sh[i] - a.sh[i]) * t;
    out.hi[i] = a.hi[i] + (b.hi[i] - a.hi[i]) * t;
  }
  return out;
}

function sample(keys: Key[], e: number, out: Key): Key {
  if (e <= keys[0].e) return lerpKey(keys[0], keys[0], 0, out);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (e <= b.e) return lerpKey(a, b, (e - a.e) / (b.e - a.e), out);
  }
  const last = keys[keys.length - 1];
  return lerpKey(last, last, 0, out);
}

/** Neues Ergebnisobjekt (einmal anlegen und an `gradeFor` übergeben) */
export function createGrade(): Grade {
  return { saturation: 1, contrast: 1, shadow: [1, 1, 1], high: [1, 1, 1], vignette: 0 };
}

/**
 * Grading für den aktuellen Zustand (schreibt in `out`, ohne Allokation). `baseVignette`: Vignette der
 * Qualitätsstufe. Bedeckt/Nebel: Tageszeit-Tönung gedämpft, Sättigung/Kontrast nach Wetter-Empfehlung.
 */
export function gradeFor(input: GradeInput, interior: boolean, baseVignette: number, out: Grade = createGrade()): Grade {
  let k: Key;
  if (interior) k = lerpKey(INTERIOR, INTERIOR, 0, _a);
  else {
    k = sample(input.morning ? KEYS_AM : KEYS_PM, input.sunElev, _a);
    // Bedeckt: Tönung neutraler (tagsüber), nachts bleibt die Mondkühle weitgehend
    const day = Math.min(1, Math.max(0, (input.sunElev + 0.1) / 0.2));
    lerpKey(k, OVERCAST, Math.min(1, Math.max(0, input.overcast)) * 0.75 * day, k);
  }
  const ws = interior ? 1 : input.weatherSat;
  const wc = interior ? 1 : input.weatherContrast;
  out.saturation = k.sat * ws;
  out.contrast = 1 + (k.con - 1) * wc - (1 - wc) * 0.5;
  for (let i = 0; i < 3; i++) {
    out.shadow[i] = k.sh[i];
    out.high[i] = k.hi[i];
  }
  out.vignette = baseVignette + (interior ? -0.04 : input.weatherVignette);
  return out;
}
