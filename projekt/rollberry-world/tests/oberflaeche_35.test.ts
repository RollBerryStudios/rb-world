import { describe, expect, it } from 'vitest';
import { QUESTS } from '../src/data/quests';
import { shortGoal } from '../src/ui/hud';

/** Oberfläche 3.5: kurze Ziele in der Anzeige */

describe('Oberfläche 3.5', () => {
  it('Ziel in der Anzeige: ohne den Hinweis in Klammern am Ende', () => {
    expect(shortGoal('Sprich mit Berthold im Goldenen Krug am Marktplatz (hingehen und ansprechen)')).toBe('Sprich mit Berthold im Goldenen Krug am Marktplatz');
    expect(shortGoal('Finde die (alte) Mühle')).toBe('Finde die (alte) Mühle');
  });

  it('kein Ziel wird durch das Kürzen leer', () => {
    for (const q of QUESTS) for (const st of q.stages) for (const o of st.objectives) expect(shortGoal(o.text).length, `${q.id}: ${o.text}`).toBeGreaterThan(5);
  });
});
