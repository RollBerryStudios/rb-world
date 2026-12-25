import { activeKeymap, type Keymap } from '../systems/keymap';

/**
 * Controller (Version 2.16): Ein Standard-Gamepad wird in dieselben Tastendrücke übersetzt, die auch die Tastatur
 * liefert – Bewegung, Fenster, Gespräche und Menüs laufen damit ohne eigene Sonderwege. Der rechte Stick dreht die
 * Kamera wie die gezogene Maus.
 *
 * Belegung: linker Stick Bewegung · rechter Stick Kamera · A Interagieren/Bestätigen · B Zurück/Menü · X Springen ·
 * Y Inventar · LB Rennen (halten) · RB Heiltrank · LT Schleichen · RT Karte · Ansicht Tagebuch · Start Menü ·
 * Steuerkreuz Auswahl in Gesprächen und Menüs.
 */

/** Totzone der Sticks (Bewegung) bzw. des Kamerasticks */
export const PAD_DEADZONE = 0.38;
export const PAD_LOOK_DEADZONE = 0.2;
/** Kameradrehung bei vollem Ausschlag in „Mauspixeln“ je Sekunde */
export const PAD_LOOK_SPEED = 620;

export interface PadKey {
  code: string;
  key: string;
}

/** `KeyboardEvent.key` passend zum Tastencode (soweit die Oberfläche es auswertet) */
export function keyForCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return ' ';
  if (code.startsWith('Shift')) return 'Shift';
  if (code.startsWith('Control')) return 'Control';
  if (code.startsWith('Alt')) return 'Alt';
  return code;
}

/**
 * Zustand eines Gamepads als gedrückte Tasten (je Eingang höchstens eine) und Kamerabewegung des rechten Sticks.
 * Reine Funktion: Achsen −1 … 1, `pressed[i]` nach der Standardbelegung (0 = A, 1 = B, …, 12–15 = Steuerkreuz).
 */
export function readPad(axes: readonly number[], pressed: readonly boolean[], km: Keymap): { down: Record<string, PadKey>; look: [number, number] } {
  const down: Record<string, PadKey> = {};
  const put = (id: string, on: boolean, code: string): void => {
    if (on) down[id] = { code, key: keyForCode(code) };
  };
  const lx = axes[0] ?? 0, ly = axes[1] ?? 0;
  put('forward', ly < -PAD_DEADZONE, km.forward);
  put('back', ly > PAD_DEADZONE, km.back);
  put('left', lx < -PAD_DEADZONE, km.left);
  put('right', lx > PAD_DEADZONE, km.right);
  const b = (i: number): boolean => !!pressed[i];
  put('a', b(0), 'Enter');
  put('b', b(1) || b(9), 'Escape');
  put('x', b(2), km.jump);
  put('y', b(3), km.inventory);
  put('lb', b(4) || b(10), km.run);
  put('rb', b(5), km.heal);
  put('lt', b(6), km.sneak);
  put('rt', b(7), km.map);
  put('view', b(8), km.journal);
  put('up', b(12), 'ArrowUp');
  put('downpad', b(13), 'ArrowDown');
  put('leftpad', b(14), 'ArrowLeft');
  put('rightpad', b(15), 'ArrowRight');
  const curve = (v: number): number => (Math.abs(v) < PAD_LOOK_DEADZONE ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - PAD_LOOK_DEADZONE) / (1 - PAD_LOOK_DEADZONE), 1.6));
  return { down, look: [curve(axes[2] ?? 0), curve(axes[3] ?? 0)] };
}

export class GamepadInput {
  /** gerade gehaltene Eingänge → gesendeter Tastencode */
  private held = new Map<string, PadKey>();
  /** Name des zuletzt gesehenen Controllers (leer: keiner) */
  name = '';

  private send(type: 'keydown' | 'keyup', k: PadKey): void {
    const target = typeof document !== 'undefined' && document.body ? document.body : window;
    target.dispatchEvent(new KeyboardEvent(type, { code: k.code, key: k.key, bubbles: true, cancelable: true }));
  }

  /** Alle gehaltenen Tasten loslassen (Controller getrennt, Fenster verliert den Fokus) */
  release(): void {
    for (const k of this.held.values()) this.send('keyup', k);
    this.held.clear();
  }

  /** Einmal je Bild: Tastendrücke senden; liefert die Kamerabewegung (dx, dy) für dieses Bild */
  poll(dt: number): { dx: number; dy: number } {
    const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) {
      if (this.held.size) this.release();
      this.name = '';
      return { dx: 0, dy: 0 };
    }
    this.name = pad.id;
    const { down, look } = readPad(pad.axes, pad.buttons.map((b) => b.pressed), activeKeymap());
    for (const [id, k] of this.held) {
      if (!down[id] || down[id].code !== k.code) {
        this.send('keyup', k);
        this.held.delete(id);
      }
    }
    for (const id of Object.keys(down)) {
      if (!this.held.has(id)) {
        this.held.set(id, down[id]);
        this.send('keydown', down[id]);
      }
    }
    const step = PAD_LOOK_SPEED * Math.min(dt, 0.05);
    return { dx: look[0] * step, dy: look[1] * step };
  }
}
