import { describe, expect, it } from 'vitest';
import { QUESTS } from '../src/data/quests';
import { readingTime, wholeSentences } from '../src/systems/sentences';

/**
 * Einblendungen zeigen ganze Sätze (Version 2.24). Anlass: Der Tagebucheintrag zum allerersten Auftrag endet mit dem
 * Hinweis auf Tagebuch (J) und Karte (M) – die Einblendung schnitt ihn nach 217 Zeichen und drei Zeilen ab.
 */
describe('Einblendungen: ganze Sätze statt abgeschnittener Texte', () => {
  // alles, was als Einblendung erscheinen kann: Zusammenfassung, Einträge der Stufen und der Ausgänge
  const journals = QUESTS.flatMap((q) => [q.summary, ...q.stages.map((s) => s.journal), ...Object.values(q.endings).map((e) => e.journal)].filter((t): t is string => !!t));

  it('kurze Texte bleiben unverändert', () => {
    expect(wholeSentences('Ein Satz. Noch einer.')).toBe('Ein Satz. Noch einer.');
  });

  it('der erste Eintrag des Spiels erscheint vollständig – mit dem Hinweis auf Tagebuch und Karte', () => {
    const first = QUESTS.find((q) => q.id === 'q_arrival')!.endings.arrived.journal;
    expect(first).toContain('Tagebuch (J)');
    expect(wholeSentences(first)).toBe(first);
  });

  it('kein Tagebuchtext endet in der Einblendung mitten im Satz; höchstens 250 Zeichen, außer der erste Satz ist länger', () => {
    const bad: string[] = [];
    for (const j of journals) {
      const t = wholeSentences(j);
      if (!j.startsWith(t)) bad.push(`kein Anfang des Eintrags: ${t.slice(0, 60)}`);
      if (t.length < j.trim().length && !/[.!?…][“”"’')\]]*$/.test(t)) bad.push(`endet mitten im Satz: …${t.slice(-50)}`);
      if (t.length > 250 && /[.!?…][“”"’')\]]*\s+\S/.test(t.slice(0, 250))) {
        // länger als die Grenze ist nur erlaubt, wenn es ein einzelner Satz samt Nachsatz ist
        const firstEnd = t.search(/[.!?…][“”"’')\]]*\s+[A-ZÄÖÜ„]/);
        if (firstEnd >= 0 && firstEnd < 250) bad.push(`über 250 Zeichen trotz Satzende davor: ${t.slice(0, 60)}`);
      }
      if (!t.length) bad.push('leer');
    }
    expect(bad).toEqual([]);
  });

  it('ein Nachsatz hinter wörtlicher Rede bleibt bei seinem Satz', () => {
    const t = `${'A'.repeat(200)}. „Bei Wölfen sehe ich nur den Wolf“, sagt er. Dann folgt noch ein langer Satz, der nicht mehr hineinpasst und deshalb wegfällt.`;
    expect(wholeSentences(t)).toBe(`${'A'.repeat(200)}. „Bei Wölfen sehe ich nur den Wolf“, sagt er.`);
  });

  it('die Anzeigedauer wächst mit der Länge und bleibt zwischen 5 und 13 Sekunden', () => {
    expect(readingTime('Kurz.')).toBe(5000);
    expect(readingTime('x'.repeat(200))).toBe(11500);
    expect(readingTime('x'.repeat(900))).toBe(13000);
  });
});
