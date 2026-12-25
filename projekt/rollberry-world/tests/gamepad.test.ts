import { describe, expect, it } from 'vitest';
import { PAD_DEADZONE, keyForCode, readPad } from '../src/engine/gamepad';
import { clearDailyFlags } from '../src/data/dialogs/hurdles';
import { DEFAULT_KEYMAP, rebind } from '../src/systems/keymap';
import { INV_COLUMNS, gridStep } from '../src/ui/inventory';

/** Controller (Version 2.16): Standard-Gamepad → Tastendrücke und Kamerabewegung */

const none = (): boolean[] => new Array(16).fill(false);
const press = (...i: number[]): boolean[] => { const b = none(); for (const k of i) b[k] = true; return b; };

describe('Controller', () => {
  it('linker Stick bewegt über die gewählte Tastenbelegung; innerhalb der Totzone geschieht nichts', () => {
    expect(readPad([0, 0, 0, 0], none(), DEFAULT_KEYMAP).down).toEqual({});
    expect(readPad([PAD_DEADZONE - 0.05, -(PAD_DEADZONE - 0.05), 0, 0], none(), DEFAULT_KEYMAP).down).toEqual({});
    const d = readPad([0.9, -0.8, 0, 0], none(), DEFAULT_KEYMAP).down;
    expect(d.forward.code).toBe('KeyW');
    expect(d.right.code).toBe('KeyD');
    expect(d.back).toBeUndefined();
    // folgt einer geänderten Belegung
    const r = rebind(DEFAULT_KEYMAP, 'forward', 'KeyT');
    if (!r.ok) throw new Error('Belegung');
    expect(readPad([0, -1, 0, 0], none(), r.map).down.forward).toEqual({ code: 'KeyT', key: 't' });
  });

  it('Knöpfe: A bestätigt, B und Start führen zurück, Schultertasten und Steuerkreuz wie beschrieben', () => {
    const d = readPad([0, 0, 0, 0], press(0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13), DEFAULT_KEYMAP).down;
    expect(d.a).toEqual({ code: 'Enter', key: 'Enter' });
    expect(d.b).toEqual({ code: 'Escape', key: 'Escape' });
    expect(d.x).toEqual({ code: 'Space', key: ' ' });
    expect(d.y.code).toBe(DEFAULT_KEYMAP.inventory);
    expect(d.lb.code).toBe(DEFAULT_KEYMAP.run);
    expect(d.rb.code).toBe(DEFAULT_KEYMAP.heal);
    expect(d.lt.code).toBe(DEFAULT_KEYMAP.sneak);
    expect(d.rt.code).toBe(DEFAULT_KEYMAP.map);
    expect(d.view.code).toBe(DEFAULT_KEYMAP.journal);
    expect(d.up.code).toBe('ArrowUp');
    expect(d.downpad.code).toBe('ArrowDown');
    expect(readPad([0, 0, 0, 0], press(9), DEFAULT_KEYMAP).down.b.code).toBe('Escape');
  });

  it('rechter Stick: Totzone, Vorzeichen, voller Ausschlag = 1, feinfühlig bei kleinem Ausschlag', () => {
    expect(readPad([0, 0, 0.1, -0.15], none(), DEFAULT_KEYMAP).look).toEqual([0, 0]);
    const full = readPad([0, 0, 1, -1], none(), DEFAULT_KEYMAP).look;
    expect(full[0]).toBeCloseTo(1, 6);
    expect(full[1]).toBeCloseTo(-1, 6);
    const half = readPad([0, 0, 0.6, 0], none(), DEFAULT_KEYMAP).look[0];
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(0.5);
  });

  it('Zeichen zum Tastencode, wie die Oberfläche sie auswertet', () => {
    expect(keyForCode('KeyE')).toBe('e');
    expect(keyForCode('Space')).toBe(' ');
    expect(keyForCode('ShiftLeft')).toBe('Shift');
    expect(keyForCode('Escape')).toBe('Escape');
    expect(keyForCode('Digit3')).toBe('3');
  });
});

describe('Auswahl mit Pfeiltasten und Steuerkreuz', () => {
  it('Raster: links/rechts ein Feld, auf/ab eine Zeile, andere Tasten nichts', () => {
    expect(gridStep('ArrowRight', INV_COLUMNS)).toBe(1);
    expect(gridStep('ArrowLeft', INV_COLUMNS)).toBe(-1);
    expect(gridStep('ArrowDown', INV_COLUMNS)).toBe(INV_COLUMNS);
    expect(gridStep('ArrowUp', INV_COLUMNS)).toBe(-INV_COLUMNS);
    expect(gridStep('Enter', INV_COLUMNS)).toBe(0);
    expect(INV_COLUMNS).toBe(8);
  });
});

describe('Tagesflags', () => {
  it('Tageswechsel löscht daily.* (Kreis halten, Fische, Vorführung) und lässt alles andere stehen', () => {
    const flags: Record<string, boolean> = { 'daily.circle_tended': true, 'daily.fish.trout': true, 'q_coal.lit': true, 'ilvara.oath_done': true };
    clearDailyFlags(flags);
    expect(flags['daily.circle_tended']).toBeFalsy();
    expect(flags['daily.fish.trout']).toBeFalsy();
    expect(flags['q_coal.lit']).toBe(true);
    expect(flags['ilvara.oath_done']).toBe(true);
  });
});

