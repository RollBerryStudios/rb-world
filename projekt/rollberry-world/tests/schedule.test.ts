import { describe, expect, it } from 'vitest';
import type { NpcDef, ScheduleEntry } from '../src/data/types';
import { NPCS, getNpc } from '../src/data/npcs';
import { activeEntry, minutesUntilNextChange, nextChangeMinute, normalizeMinute, scheduleNodeIds } from '../src/systems/schedule';

const H = (h: number) => h * 60;

function npcWith(schedule: ScheduleEntry[]): NpcDef {
  return { ...getNpc('berthold'), id: 'test', schedule };
}

describe('activeEntry', () => {
  it('Berthold: letzter Eintrag mit at ≤ Minute', () => {
    const b = getNpc('berthold'); // 0 sleep, 6:30 sweep, 7:30 counter, 23:30 sleep
    expect(activeEntry(b, 0).index).toBe(0);
    expect(activeEntry(b, H(6.5) - 1).index).toBe(0);
    expect(activeEntry(b, H(6.5)).index).toBe(1);
    expect(activeEntry(b, H(6.5) + 0.5).entry.node).toBe('tavern.floor2');
    expect(activeEntry(b, H(12)).entry.node).toBe('tavern.counter');
    expect(activeEntry(b, H(23.5) - 0.001).index).toBe(2);
    expect(activeEntry(b, H(23.5)).index).toBe(3);
    expect(activeEntry(b, 1439.9).index).toBe(3);
  });

  it('zyklisch: vor dem ersten Eintrag gilt der letzte des Vortags', () => {
    const npc = npcWith([
      { at: H(6), node: 'a', activity: 'idle' },
      { at: H(12), node: 'b', activity: 'idle' },
      { at: H(22), node: 'c', activity: 'sleep' },
    ]);
    expect(activeEntry(npc, H(3))).toEqual({ entry: npc.schedule[2], index: 2 });
    expect(activeEntry(npc, 0).index).toBe(2);
    expect(activeEntry(npc, H(6)).index).toBe(0);
    expect(activeEntry(npc, H(23)).index).toBe(2);
  });

  it('normalisiert Minuten außerhalb von [0, 1440)', () => {
    const b = getNpc('berthold');
    expect(activeEntry(b, 1440).index).toBe(0);
    expect(activeEntry(b, 1440 + H(8)).index).toBe(2);
    expect(activeEntry(b, -1).index).toBe(3); // 23:59 des Vortags
    expect(activeEntry(b, -H(17)).index).toBe(1); // 07:00
    expect(normalizeMinute(-0.5)).toBeCloseTo(1439.5, 9);
    expect(normalizeMinute(2880 + 5)).toBe(5);
  });

  it('unsortierte Tagespläne und gleiche Startzeiten', () => {
    const npc = npcWith([
      { at: H(20), node: 'evening', activity: 'drink' },
      { at: H(8), node: 'work', activity: 'work_hammer' },
      { at: H(8), node: 'work2', activity: 'idle' },
      { at: H(1), node: 'sleep', activity: 'sleep' },
    ]);
    expect(activeEntry(npc, H(0.5)).entry.node).toBe('evening');
    expect(activeEntry(npc, H(2)).entry.node).toBe('sleep');
    expect(activeEntry(npc, H(9))).toEqual({ entry: npc.schedule[2], index: 2 }); // späterer gewinnt
    expect(activeEntry(npc, H(21)).index).toBe(0);
  });

  it('ein Eintrag gilt den ganzen Tag; leerer Plan wirft', () => {
    const one = npcWith([{ at: H(5), node: 'x', activity: 'guard' }]);
    for (const m of [0, H(4.9), H(5), H(23)]) expect(activeEntry(one, m).index).toBe(0);
    expect(() => activeEntry(npcWith([]), 0)).toThrow();
  });

  it('Einträge mit Bedingung gelten nur, wenn die Geschichte es sagt (Yaevis’ Nachtwache, Allanon am Mundloch)', () => {
    const yaevis = NPCS.find((n) => n.id === 'yaevis')!;
    const allanon = NPCS.find((n) => n.id === 'allanon')!;
    const all = () => true;
    // ohne erfüllte Bedingung: der gewohnte Tag
    expect(activeEntry(yaevis, H(22)).entry.node).toBe('camp.b4');
    expect(activeEntry(allanon, H(9.5)).entry.node).toBe('road.branch');
    // mit erfüllter Bedingung: Yaevis bricht um 21:30 zum Mundloch auf
    expect(activeEntry(yaevis, H(22), all).entry.node).toBe('mine.watch');
    expect(activeEntry(yaevis, H(20), all).entry.node).toBe('camp.f4');
    // der Weg dauert gut zwei Stunden: Sie bleibt über Mitternacht und kehrt um fünf ans Ufer zurück
    expect(activeEntry(yaevis, H(1), all).entry.node).toBe('mine.watch');
    expect(activeEntry(yaevis, H(6), all).entry.node).toBe('camp.bank');
    expect(activeEntry(yaevis, H(1)).entry.node).toBe('camp.b4');
    // Allanon wartet tagsüber am Mundloch und sitzt abends weiter am Feuer
    for (const h of [7.5, 9.5, 12, 16]) expect(activeEntry(allanon, H(h), all).entry.node).toBe('mine.wait');
    expect(activeEntry(allanon, H(19), all).entry.node).toBe('camp.f5');
    expect(activeEntry(allanon, H(23), all).entry.node).toBe('camp.b5');
    // die Bedingungen hängen an den Aufträgen
    expect(JSON.stringify(yaevis.schedule.find((e) => e.node === 'mine.watch')!.when)).toContain('yaevis.tracks_done');
    expect(JSON.stringify(allanon.schedule.find((e) => e.node === 'mine.wait')!.when)).toContain('thorwall.vigil_ready');
  });

  it('alle NPCs: Ergebnis stimmt minutengenau mit einer Referenz überein', () => {
    for (const npc of NPCS) {
      // fester Tagesplan: Einträge mit Bedingung (`when`) zählen ohne Spielstand nicht
      const sorted = npc.schedule.filter((e) => !e.when).sort((a, b) => a.at - b.at);
      for (const e of npc.schedule) {
        expect(e.at).toBeGreaterThanOrEqual(0);
        expect(e.at).toBeLessThan(1440);
      }
      for (let m = 0; m < 1440; m++) {
        let ref = sorted[sorted.length - 1];
        for (const e of sorted) if (e.at <= m) ref = e;
        const { entry, index } = activeEntry(npc, m);
        expect(entry).toBe(ref);
        expect(npc.schedule[index]).toBe(entry);
      }
    }
  });
});

describe('nextChangeMinute / minutesUntilNextChange', () => {
  it('nächster Wechsel (zyklisch)', () => {
    const b = getNpc('berthold'); // 0, 390, 450, 1410
    expect(nextChangeMinute(b, 0)).toBe(390);
    expect(nextChangeMinute(b, 389.5)).toBe(390);
    expect(nextChangeMinute(b, 390)).toBe(450);
    expect(nextChangeMinute(b, 1000)).toBe(1410);
    expect(nextChangeMinute(b, 1420)).toBe(0);
    expect(minutesUntilNextChange(b, 1420)).toBe(20);
    expect(minutesUntilNextChange(b, 0)).toBe(390);
    const npc = npcWith([
      { at: H(6), node: 'a', activity: 'idle' },
      { at: H(22), node: 'c', activity: 'sleep' },
    ]);
    expect(nextChangeMinute(npc, H(23))).toBe(H(6));
    expect(minutesUntilNextChange(npc, H(23))).toBe(H(7));
    const one = npcWith([{ at: H(5), node: 'x', activity: 'guard' }]);
    expect(nextChangeMinute(one, H(5))).toBe(H(5));
    expect(minutesUntilNextChange(one, H(5))).toBe(1440);
  });

  it('nach dem Wechsel ist ein anderer Eintrag aktiv', () => {
    for (const npc of NPCS) {
      for (let m = 0; m < 1440; m += 7) {
        const next = nextChangeMinute(npc, m);
        const until = minutesUntilNextChange(npc, m);
        expect(until).toBeGreaterThan(0);
        expect(until).toBeLessThanOrEqual(1440);
        expect(normalizeMinute(m + until)).toBeCloseTo(next, 9);
        // bis kurz vor dem Wechsel bleibt der Eintrag gleich
        expect(activeEntry(npc, m + until - 0.01).index).toBe(activeEntry(npc, m).index);
      }
    }
  });
});

describe('scheduleNodeIds', () => {
  it('enthält Knoten und wander-Listen ohne Duplikate', () => {
    const rhogar = getNpc('rhogar');
    const ids = scheduleNodeIds(rhogar);
    expect(ids).toContain('bridge.guard');
    expect(ids).toContain('watch.patrol3');
    expect(ids).toContain('temple.lane');
    expect(new Set(ids).size).toBe(ids.length);
  });
});
