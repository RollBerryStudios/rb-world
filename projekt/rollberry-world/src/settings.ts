import { DEFAULT_KEYMAP, sanitizeKeymap } from './systems/keymap';
import type { Quality, Settings } from './ui/api';

const KEY = 'eichenfurt.settings';

/**
 * Automatische Grafikqualität: Stufe, die die Erkennung beim Start (main.ts, `classifyGpu`) bzw. die Abstufung zur
 * Laufzeit (`Graphics.onAutoQuality`) gewählt hat. `null` = noch nicht erkannt (Tests, Werkzeuge).
 */
let autoTier: Quality | null = null;
let autoReason = '';
let autoCeiling: Quality = 'high';

/**
 * Ergebnis der automatischen Erkennung bzw. Abstufung festhalten (vor `loadSettings` aufrufen).
 * `ceiling`: höchste Stufe für die automatische Anhebung (nur bei der Erkennung; ohne Angabe bleibt sie).
 */
export function setAutoQuality(tier: Quality, reason: string, ceiling?: Quality): void {
  autoTier = tier;
  autoReason = reason;
  if (ceiling) autoCeiling = ceiling;
}

/** Gewählte automatische Stufe mit Begründung (für die Anzeige), `null` = unbekannt */
export function autoQualityInfo(): { tier: Quality; reason: string; ceiling: Quality } | null {
  return autoTier ? { tier: autoTier, reason: autoReason, ceiling: autoCeiling } : null;
}

/** wählbare Oberflächengrößen (Faktor auf die automatische Größe) */
export const UI_SCALES = [0.85, 1, 1.15, 1.3];

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  ambientVolume: 0.7,
  effectsVolume: 0.8,
  /** Grundwert ist die automatisch erkannte Stufe (ohne Erkennung „Hoch“) */
  get quality(): Quality {
    return autoTier ?? 'high';
  },
  autoQuality: true,
  renderScale: 1,
  fov: 62,
  mouseSensitivity: 1,
  invertY: false,
  showCompass: false,
  uiVersion: 2,
  showMinimap: true,
  showFps: false,
  difficulty: 'normal',
  adaptiveResolution: true,
  cinematicDialog: true,
  textSpeed: 'normal',
  msaa: false,
  ambientOcclusion: true,
  frameLimit: 'auto',
  pauseOnBlur: true,
  showHints: true,
  uiScale: 1,
  runToggle: false,
  reduceFlashes: false,
  keys: { ...DEFAULT_KEYMAP },
};

/**
 * Einstellungen werden getrennt vom Spielstand im Browser gespeichert.
 * Mit „Automatisch“ wird die Qualität bei jedem Start neu aus der erkannten Stufe bestimmt.
 */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return resolveAutoQuality({ ...DEFAULT_SETTINGS });
    const parsed = migrateSettings(JSON.parse(raw) as Partial<Settings>);
    return resolveAutoQuality(sanitizeSettings({ ...DEFAULT_SETTINGS, ...parsed }));
  } catch {
    return resolveAutoQuality({ ...DEFAULT_SETTINGS });
  }
}

/**
 * Ältere gespeicherte Einstellungen (ohne `autoQuality`) sanft übernehmen: Wer bewusst „Niedrig“ oder „Mittel“
 * gewählt hatte, behält diese Wahl (manuell). „Hoch“ war bisher der Grundwert und wird zu „Automatisch“ – auf
 * kräftiger Grafik bleibt es dabei „Hoch“, schwächere Rechner bekommen eine passende Stufe.
 */
export function migrateSettings(s: Partial<Settings>): Partial<Settings> {
  if (!s || typeof s !== 'object') return {};
  let out = s;
  if (typeof s.autoQuality !== 'boolean') out = { ...out, autoQuality: !(s.quality === 'low' || s.quality === 'medium') };
  // 3.5: Der Kompass ist aus, bis man ihn einschaltet (Übersichtskarte und Entfernung zeigen den Weg). Er war vorher
  // immer an, der gespeicherte Wert sagt also nichts über eine eigene Wahl.
  if (s.uiVersion === undefined) out = { ...out, showCompass: false, uiVersion: 2 };
  return out;
}

/** Bei „Automatisch“ die erkannte Stufe einsetzen (ohne Erkennung bleibt die gespeicherte Stufe) */
export function resolveAutoQuality(s: Settings): Settings {
  if (s.autoQuality && autoTier) s.quality = autoTier;
  return s;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Speicher nicht verfügbar – Einstellungen gelten nur für diese Sitzung */
  }
}

const num = (v: unknown, d: number, a: number, b: number) => (typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : d);

export function sanitizeSettings(s: Partial<Settings>): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    masterVolume: num(s.masterVolume, d.masterVolume, 0, 1),
    musicVolume: num(s.musicVolume, d.musicVolume, 0, 1),
    ambientVolume: num(s.ambientVolume, d.ambientVolume, 0, 1),
    effectsVolume: num(s.effectsVolume, d.effectsVolume, 0, 1),
    quality: s.quality === 'low' || s.quality === 'medium' || s.quality === 'high' || s.quality === 'ultra' ? s.quality : d.quality,
    autoQuality: typeof s.autoQuality === 'boolean' ? s.autoQuality : (d.autoQuality ?? true),
    renderScale: num(s.renderScale, d.renderScale, 0.5, 1),
    fov: num(s.fov, d.fov, 50, 90),
    mouseSensitivity: num(s.mouseSensitivity, d.mouseSensitivity, 0.25, 3),
    invertY: typeof s.invertY === 'boolean' ? s.invertY : d.invertY,
    showCompass: typeof s.showCompass === 'boolean' ? s.showCompass : d.showCompass,
    uiVersion: 2,
    showMinimap: typeof s.showMinimap === 'boolean' ? s.showMinimap : d.showMinimap,
    showFps: typeof s.showFps === 'boolean' ? s.showFps : d.showFps,
    difficulty: s.difficulty === 'story' || s.difficulty === 'normal' || s.difficulty === 'hard' ? s.difficulty : d.difficulty,
    adaptiveResolution: typeof s.adaptiveResolution === 'boolean' ? s.adaptiveResolution : d.adaptiveResolution,
    cinematicDialog: typeof s.cinematicDialog === 'boolean' ? s.cinematicDialog : d.cinematicDialog,
    msaa: typeof s.msaa === 'boolean' ? s.msaa : (d.msaa ?? false),
    ambientOcclusion: typeof s.ambientOcclusion === 'boolean' ? s.ambientOcclusion : (d.ambientOcclusion ?? true),
    textSpeed: s.textSpeed === 'slow' || s.textSpeed === 'normal' || s.textSpeed === 'fast' || s.textSpeed === 'instant' ? s.textSpeed : d.textSpeed,
    frameLimit: s.frameLimit === 'auto' || s.frameLimit === '30' || s.frameLimit === '60' || s.frameLimit === 'off' ? s.frameLimit : (d.frameLimit ?? 'auto'),
    pauseOnBlur: typeof s.pauseOnBlur === 'boolean' ? s.pauseOnBlur : (d.pauseOnBlur ?? true),
    showHints: typeof s.showHints === 'boolean' ? s.showHints : (d.showHints ?? true),
    // feste Stufen (gleiche Werte wie die Auswahl in den Einstellungen)
    uiScale: UI_SCALES.includes(s.uiScale as number) ? (s.uiScale as number) : (d.uiScale ?? 1),
    runToggle: typeof s.runToggle === 'boolean' ? s.runToggle : (d.runToggle ?? false),
    reduceFlashes: typeof s.reduceFlashes === 'boolean' ? s.reduceFlashes : (d.reduceFlashes ?? false),
    // ungültige, gesperrte oder doppelt belegte Tasten fallen auf die Standardtaste zurück
    keys: sanitizeKeymap(s.keys),
  };
}
