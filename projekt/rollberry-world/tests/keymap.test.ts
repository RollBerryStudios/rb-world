import { afterEach, describe, expect, it } from 'vitest';
import { sanitizeSettings } from '../src/settings';
import { HINTS } from '../src/systems/hints';
import {
  ACTIONS, DEFAULT_KEYMAP, actionForCode, isBindable, isDefaultKeymap, keyLabel, keyOf, keymapVersion, rebind, sanitizeKeymap, setActiveKeymap,
  setKeyLayout,
} from '../src/systems/keymap';

/** Tastenbelegung: Prüfen, Umbelegen mit Tausch, Beschriftung, Übernahme in Einstellungen und Tipps */

afterEach(() => {
  setActiveKeymap(DEFAULT_KEYMAP);
  setKeyLayout({});
});

describe('Tastenbelegung: Regeln', () => {
  it('Standardbelegung ist vollständig, eindeutig und belegbar', () => {
    const codes = ACTIONS.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(isBindable(c), c).toBe(true);
    expect(isDefaultKeymap(DEFAULT_KEYMAP)).toBe(true);
    expect(DEFAULT_KEYMAP.interact).toBe('KeyE');
  });

  it('Tasten mit fester Aufgabe sind nicht belegbar', () => {
    for (const c of ['Escape', 'Enter', 'F1', 'F5', 'F9', 'Digit1', 'Digit8', 'ArrowUp', 'Tab', 'MetaLeft', '', 'Quatsch']) expect(isBindable(c), c).toBe(false);
    for (const c of ['KeyF', 'Digit9', 'Digit0', 'ControlLeft', 'Numpad5', 'Comma']) expect(isBindable(c), c).toBe(true);
    expect(rebind(DEFAULT_KEYMAP, 'interact', 'Escape').ok).toBe(false);
  });

  it('Umbelegen: freie Taste wird übernommen, belegte Taste tauscht', () => {
    const a = rebind(DEFAULT_KEYMAP, 'interact', 'KeyF');
    expect(a.ok && a.map.interact).toBe('KeyF');
    expect(a.ok && a.swapped).toBeUndefined();
    // E → Schleichen: Interagieren bekommt dafür X
    const b = rebind(DEFAULT_KEYMAP, 'sneak', 'KeyE');
    expect(b.ok).toBe(true);
    if (b.ok) {
      expect(b.swapped).toBe('interact');
      expect(b.map.sneak).toBe('KeyE');
      expect(b.map.interact).toBe('KeyX');
      expect(new Set(Object.values(b.map)).size).toBe(ACTIONS.length);
      expect(actionForCode(b.map, 'KeyE')).toBe('sneak');
    }
    // dieselbe Taste noch einmal: nichts ändert sich
    const c = rebind(DEFAULT_KEYMAP, 'jump', 'Space');
    expect(c.ok && isDefaultKeymap(c.map)).toBe(true);
  });

  it('gespeicherte Belegung wird geprüft: Unsinn, Gesperrtes und Doppeltes fallen zurück', () => {
    expect(sanitizeKeymap(undefined)).toEqual(DEFAULT_KEYMAP);
    expect(sanitizeKeymap({ interact: 'KeyF', fremd: 'KeyG' })).toEqual({ ...DEFAULT_KEYMAP, interact: 'KeyF' });
    expect(sanitizeKeymap({ interact: 'Escape', jump: 42 })).toEqual(DEFAULT_KEYMAP);
    // zwei Aktionen auf derselben Taste: die erste behält sie, die zweite bekommt ihre Standardtaste
    expect(sanitizeKeymap({ interact: 'KeyF', sneak: 'KeyF' })).toEqual({ ...DEFAULT_KEYMAP, interact: 'KeyF' });
    // Standardtaste der zweiten ist inzwischen vergeben → ganze Standardbelegung
    expect(sanitizeKeymap({ interact: 'KeyX', sneak: 'KeyX' })).toEqual(DEFAULT_KEYMAP);
    const s = sanitizeSettings({ keys: { interact: 'KeyF', heal: 'F5' } });
    expect(s.keys).toEqual({ ...DEFAULT_KEYMAP, interact: 'KeyF' });
  });
});

describe('Tastenbelegung: Beschriftung', () => {
  it('nennt Tasten verständlich und folgt dem Tastaturlayout', () => {
    expect(keyLabel('KeyE')).toBe('E');
    expect(keyLabel('Space')).toBe('Leertaste');
    expect(keyLabel('ShiftLeft')).toBe('Umschalt');
    expect(keyLabel('Digit9')).toBe('9');
    expect(keyLabel('')).toBe('–');
    expect(keyLabel('KeyY')).toBe('Y');
    setKeyLayout({ KeyY: 'z', KeyZ: 'y', Space: ' ' });
    expect(keyLabel('KeyY')).toBe('Z');
    expect(keyLabel('Space')).toBe('Leertaste');
  });

  it('Anzeige und Tipps nennen die gewählte Taste', () => {
    const v = keymapVersion();
    const r = rebind(DEFAULT_KEYMAP, 'interact', 'KeyF');
    if (r.ok) setActiveKeymap(r.map);
    expect(keymapVersion()).toBeGreaterThan(v);
    expect(keyOf('interact')).toBe('F');
    const hint = HINTS.find((h) => h.id === 'interact')!;
    const text = (hint.text as (c: never) => string)(undefined as never);
    expect(text).toContain('Mit F oder Linksklick');
    expect(text).not.toContain('Mit E ');
  });
});
