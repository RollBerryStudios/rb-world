/**
 * Tastenbelegung (Version 2.4): frei wählbare Tasten für Bewegung, Handlungen und Fenster.
 *
 * Gespeichert wird je Aktion der Tastencode (`KeyboardEvent.code`, also die Position auf der Tastatur – unabhängig
 * von QWERTZ/AZERTY). Fest bleiben: Pfeiltasten (zweite Bewegungsbelegung), Eingabe (zweites „Interagieren“),
 * 1–8 (Fähigkeiten), Esc, F1 (Hilfe), F5/F9 (Schnellspeichern/-laden) und die Tasten im Gespräch.
 *
 * Reine Logik ohne DOM: Prüfen, Umbelegen (mit Tausch bei Doppelbelegung), Beschriftung. Die gerade gültige
 * Belegung steht zusätzlich in einem kleinen Register (`setActiveKeymap`/`keyOf`), damit Oberfläche und Tipps die
 * Tasten beschriften können, ohne die Einstellungen durchzureichen.
 */

export type ActionId =
  | 'forward' | 'back' | 'left' | 'right' | 'run' | 'jump'
  | 'interact' | 'sneak' | 'heal'
  | 'inventory' | 'hero' | 'journal' | 'map' | 'levelup';

export interface ActionDef {
  id: ActionId;
  label: string;
  /** Standardtaste */
  code: string;
  group: 'Bewegung' | 'Handlungen' | 'Fenster';
}

export const ACTIONS: ActionDef[] = [
  { id: 'forward', label: 'Vorwärts', code: 'KeyW', group: 'Bewegung' },
  { id: 'back', label: 'Rückwärts', code: 'KeyS', group: 'Bewegung' },
  { id: 'left', label: 'Links', code: 'KeyA', group: 'Bewegung' },
  { id: 'right', label: 'Rechts', code: 'KeyD', group: 'Bewegung' },
  { id: 'run', label: 'Rennen', code: 'ShiftLeft', group: 'Bewegung' },
  { id: 'jump', label: 'Springen', code: 'Space', group: 'Bewegung' },
  { id: 'interact', label: 'Interagieren', code: 'KeyE', group: 'Handlungen' },
  { id: 'sneak', label: 'Schleichen', code: 'KeyX', group: 'Handlungen' },
  { id: 'heal', label: 'Heiltrank', code: 'KeyQ', group: 'Handlungen' },
  { id: 'inventory', label: 'Inventar', code: 'KeyI', group: 'Fenster' },
  { id: 'hero', label: 'Heldenbogen', code: 'KeyC', group: 'Fenster' },
  { id: 'journal', label: 'Tagebuch', code: 'KeyJ', group: 'Fenster' },
  { id: 'map', label: 'Karte', code: 'KeyM', group: 'Fenster' },
  { id: 'levelup', label: 'Stufenaufstieg', code: 'KeyL', group: 'Fenster' },
];

export type Keymap = Record<ActionId, string>;

export const DEFAULT_KEYMAP: Keymap = Object.fromEntries(ACTIONS.map((a) => [a.id, a.code])) as Keymap;

/** Tasten mit fester Bedeutung – nicht belegbar */
const RESERVED = /^(Escape|Enter|NumpadEnter|Tab|F\d{1,2}|Digit[1-8]|Arrow(Up|Down|Left|Right)|Meta(Left|Right)|ContextMenu|PrintScreen|Pause|CapsLock|NumLock|ScrollLock)$/;
/** bekannte Tastencodes (Buchstaben, Ziffern, Satzzeichen, Ziffernblock, Umschalt/Strg/Alt, Leertaste) */
const BINDABLE = /^(Key[A-Z]|Digit[09]|Numpad\d|Numpad(Add|Subtract|Multiply|Divide|Decimal)|Space|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|IntlBackslash|Backspace|Insert|Delete|Home|End|PageUp|PageDown)$/;

/** Darf diese Taste belegt werden? */
export function isBindable(code: string): boolean {
  return typeof code === 'string' && BINDABLE.test(code) && !RESERVED.test(code);
}

const LABELS: Record<string, string> = {
  Space: 'Leertaste', ShiftLeft: 'Umschalt', ShiftRight: 'Umschalt rechts', ControlLeft: 'Strg', ControlRight: 'Strg rechts',
  AltLeft: 'Alt', AltRight: 'AltGr', Backquote: '^', Minus: 'ß', Equal: '´', BracketLeft: 'Ü', BracketRight: '+', Backslash: '#',
  Semicolon: 'Ö', Quote: 'Ä', Comma: ',', Period: '.', Slash: '-', IntlBackslash: '<', Backspace: 'Rück', Insert: 'Einfg', Delete: 'Entf',
  Home: 'Pos1', End: 'Ende', PageUp: 'Bild↑', PageDown: 'Bild↓', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×',
  NumpadDivide: 'Num ÷', NumpadDecimal: 'Num ,',
};

/** Zähler für Änderungen an Belegung oder Layout (siehe `keymapVersion`) */
let version = 0;

/** Zeichen je Tastencode laut Tastaturlayout des Rechners (Keyboard Layout Map, soweit der Browser sie liefert) */
let layout: Record<string, string> = {};

/** Tastaturlayout übernehmen (z. B. `KeyY` → „z“ auf QWERTZ); ohne Angabe gelten die Beschriftungen unten */
export function setKeyLayout(map: Record<string, string>): void {
  layout = { ...map };
  version++;
}

/**
 * Beschriftung einer Taste für die Anzeige: das Zeichen laut Tastaturlayout, sonst feste Namen (Leertaste,
 * Umschalt …) bzw. der Buchstabe des Tastencodes. Ohne Layout-Karte (Firefox, Safari) stehen auf QWERTZ bei
 * `KeyY`/`KeyZ` die vertauschten Buchstaben – die Taste selbst stimmt, da die Position zählt.
 */
export function keyLabel(code: string): string {
  if (!code) return '–';
  const ch = layout[code];
  if (ch && ch.trim().length === 1 && !/^(Space|Shift|Control|Alt)/.test(code)) return ch.toUpperCase();
  if (LABELS[code]) return LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/**
 * Gespeicherte Belegung prüfen: unbekannte Aktionen entfallen, ungültige oder gesperrte Tasten und Doppelbelegungen
 * fallen auf die Standardtaste zurück. Ergibt das selbst wieder eine Doppelbelegung, gilt die ganze Standardbelegung.
 */
export function sanitizeKeymap(raw: unknown): Keymap {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_KEYMAP };
  const used = new Set<string>();
  for (const a of ACTIONS) {
    const c = src[a.id];
    if (typeof c === 'string' && isBindable(c) && !used.has(c)) {
      out[a.id] = c;
      used.add(c);
    } else out[a.id] = '';
  }
  // Lücken mit der Standardtaste füllen, sofern sie noch frei ist
  for (const a of ACTIONS) {
    if (out[a.id]) continue;
    if (used.has(a.code)) return { ...DEFAULT_KEYMAP };
    out[a.id] = a.code;
    used.add(a.code);
  }
  return out;
}

/** Aktion, die auf dieser Taste liegt */
export function actionForCode(map: Keymap, code: string): ActionId | null {
  for (const a of ACTIONS) if (map[a.id] === code) return a.id;
  return null;
}

export type RebindResult =
  | { ok: true; map: Keymap; /** Aktion, die dafür die bisherige Taste dieser Aktion bekommen hat */ swapped?: ActionId }
  | { ok: false; reason: string };

/** Taste einer Aktion ändern; liegt sie schon auf einer anderen Aktion, tauschen beide die Tasten */
export function rebind(map: Keymap, action: ActionId, code: string): RebindResult {
  if (!isBindable(code)) return { ok: false, reason: `${keyLabel(code)} hat eine feste Aufgabe und lässt sich nicht belegen.` };
  const next = { ...map };
  const other = actionForCode(map, code);
  if (other && other !== action) {
    next[other] = map[action];
    next[action] = code;
    return { ok: true, map: next, swapped: other };
  }
  next[action] = code;
  return { ok: true, map: next };
}

/** Weicht die Belegung von der Standardbelegung ab? */
export function isDefaultKeymap(map: Keymap): boolean {
  return ACTIONS.every((a) => map[a.id] === a.code);
}

// ───────────────────────────── Register der gültigen Belegung ─────────────────────────────

let active: Keymap = { ...DEFAULT_KEYMAP };

/** Steigt bei jeder Änderung von Belegung oder Tastaturlayout – Anzeigen prüfen damit, ob sie neu beschriften müssen */
export function keymapVersion(): number {
  return version;
}

export function setActiveKeymap(map: unknown): Keymap {
  active = sanitizeKeymap(map);
  version++;
  return active;
}

export function activeKeymap(): Keymap {
  return active;
}

/** Beschriftung der Taste einer Aktion in der gültigen Belegung (für HUD, Hilfe, Tipps) */
export function keyOf(action: ActionId): string {
  return keyLabel(active[action]);
}
