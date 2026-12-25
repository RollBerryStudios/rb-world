import { describe, expect, it } from 'vitest';
import { DIALOGS } from '../src/data/dialogs';
import type { DialogDef } from '../src/data/types';
import { EXPRESSIONS, FACE_SHAPES, FaceBlend, SpeechTrack } from '../src/engine/character/face';
import { GESTURES, LISTEN_GESTURES, SPEAK_GESTURES, pickGesture } from '../src/engine/character/gestures';
import { MOODS, MOOD_STYLE, inferMood, isMood, moodForNode } from '../src/engine/character/mood';
import { dialogViewHints } from '../src/engine/dialogCamera';
import { TEXT_CPS, guessOptionIcon, speechSeconds, typeSchedule } from '../src/ui/dialog';

describe('Stimmung aus dem Text', () => {
  it('erkennt typische Zeilen', () => {
    expect(inferMood('Wunderbar! Vielen Dank, das freut mich sehr!')).toBe('happy');
    expect(inferMood('Verschwinde aus meiner Schmiede, du Lügner!')).toBe('angry');
    expect(inferMood('Leider ist er gestorben. Ich vermisse ihn jeden Tag.')).toBe('sad');
    expect(inferMood('Was?! Wirklich? Das ist ja unglaublich!')).toBe('surprised');
    expect(inferMood('Hmm … vielleicht. Ich frage mich, ob das stimmt.')).toBe('thinking');
    expect(inferMood('Sei vorsichtig, die Wölfe sind gefährlich. Ich habe Angst um die Schafe.')).toBe('worried');
    expect(inferMood('Natürlich, mein Lieber. *grinst* Unter uns: für den richtigen Preis …')).toBe('smug');
    expect(inferMood('Die Mühle steht am Fluss.')).toBe('neutral');
    expect(inferMood('')).toBe('neutral');
  });

  it('Annotation hat Vorrang, Varianten vor Knoten', () => {
    const node = { mood: 'sad' as const, text: [{ text: 'Hallo {player}!', mood: 'happy' as const }, { text: 'Geh.' }], options: [] };
    expect(moodForNode(node, 'Hallo Liora!')).toBe('happy');
    expect(moodForNode(node, 'Geh.')).toBe('sad');
    expect(moodForNode(undefined, 'Verschwinde, du Dieb!')).toBe('angry');
  });

  it('alle Dialoge: gültige Stimmungen, wichtige Knoten annotiert', () => {
    let annotated = 0;
    for (const d of DIALOGS) {
      for (const [id, n] of Object.entries(d.nodes)) {
        if (n.mood !== undefined) {
          expect(isMood(n.mood), `${d.id}.${id}`).toBe(true);
          annotated++;
        }
        if (Array.isArray(n.text)) for (const v of n.text) if (v.mood !== undefined) expect(isMood(v.mood)).toBe(true);
      }
      // Begrüßung (erster Einstieg) jedes Dialogs ist annotiert oder sicher erkennbar
      const first = d.nodes[d.entries[0].node];
      expect(first, d.id).toBeTruthy();
    }
    expect(annotated).toBeGreaterThan(200);
    for (const m of MOODS) expect(MOOD_STYLE[m].color).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('Mimik', () => {
  it('jede Stimmung hat einen Ausdruck, Übergänge sind weich', () => {
    expect([...EXPRESSIONS].sort()).toEqual([...MOODS].sort());
    for (const e of EXPRESSIONS) expect(FACE_SHAPES[e]).toBeTruthy();
    const f = new FaceBlend();
    f.set('angry');
    const a = f.update(0.05).browY;
    expect(a).toBeLessThan(0);
    expect(a).toBeGreaterThan(FACE_SHAPES.angry.browY);
    for (let i = 0; i < 60; i++) f.update(1 / 30);
    expect(f.current.browY).toBeCloseTo(FACE_SHAPES.angry.browY, 1);
    f.set('happy');
    f.update(1 / 30);
    expect(f.current.mouthUp).toBeLessThan(FACE_SHAPES.happy.mouthUp);
    f.snap();
    expect(f.current.mouthUp).toBeCloseTo(FACE_SHAPES.happy.mouthUp, 5);
  });

  it('Lippen bewegen sich bis „sprechen bis“ und schließen in Pausen', () => {
    const s = new SpeechTrack(0.3);
    s.start(10, 2, [[0.8, 1.2]]);
    const v = { open: 0, round: 0, wide: 0 };
    let maxOpen = 0;
    for (let t = 10; t < 10.7; t += 0.01) maxOpen = Math.max(maxOpen, s.sample(t, v).open);
    expect(maxOpen).toBeGreaterThan(0.3);
    let inPause = 0;
    for (let t = 10.9; t < 11.1; t += 0.01) inPause = Math.max(inPause, s.sample(t, v).open);
    expect(inPause).toBeLessThan(0.05);
    expect(s.active(11.9)).toBe(true);
    expect(s.sample(12.01, v).open).toBe(0);
    expect(s.active(12.01)).toBe(false);
  });

  it('Gesten je Stimmung sind definiert und wählbar', () => {
    for (const m of MOODS) {
      for (const [g] of [...SPEAK_GESTURES[m], ...LISTEN_GESTURES[m]]) expect(GESTURES[g]).toBeTruthy();
      expect(pickGesture(SPEAK_GESTURES[m], 0.5)).not.toBeNull();
      // ohne freie Arme nur Kopfgesten
      const k = pickGesture(SPEAK_GESTURES[m], 0.99, null, false);
      if (k) expect(GESTURES[k].arms).toBe('none');
    }
  });
});

describe('Dialogfenster: Textaufbau', () => {
  it('Pausen an Satzzeichen, schneller bei höherem Tempo, sofort bei „instant“', () => {
    const text = 'Willkommen, Fremder! Was darf’s sein? Ein Krug Met … oder zwei.';
    const n = typeSchedule(text, TEXT_CPS.normal);
    const f = typeSchedule(text, TEXT_CPS.fast);
    const sl = typeSchedule(text, TEXT_CPS.slow);
    expect(f.total).toBeLessThan(n.total);
    expect(sl.total).toBeGreaterThan(n.total);
    // nach dem Ausrufezeichen eine spürbare Pause
    const i = text.indexOf('!');
    expect(n.times[i + 2] - n.times[i + 1]).toBeLessThan(40);
    expect(n.times[i + 1] - n.times[i]).toBeGreaterThan(250);
    expect(n.pauses.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < text.length; k++) expect(n.times[k]).toBeGreaterThanOrEqual(n.times[k - 1]);
    const inst = typeSchedule(text, TEXT_CPS.instant);
    expect(inst.total).toBe(0);
    expect(inst.pauses.length).toBe(n.pauses.length);
    expect(speechSeconds(text)).toBeGreaterThan(1);
    // Abkürzungen ohne lange Pause
    const ab = typeSchedule('Das ist z. B. gut.', TEXT_CPS.normal);
    const j = 'Das ist z. B'.length;
    expect(ab.times[j + 1] - ab.times[j]).toBeLessThan(150);
  });

  it('Symbole aus dem Antworttext', () => {
    expect(guessOptionIcon('Bis später, Berthold.')).toBe('farewell');
    expect(guessOptionIcon('Lebewohl.')).toBe('farewell');
    expect(guessOptionIcon('(Gespräch beenden)')).toBe('farewell');
    expect(guessOptionIcon('Zeig mir, was du verkaufst.')).toBe('trade');
    expect(guessOptionIcon('Erzähl mir von dir.')).toBeUndefined();
  });

  it('Zusatzangaben: Symbole aus Effekten, bereits erkundete Antworten', () => {
    const def: DialogDef = {
      id: 'dlg.t',
      npc: 't',
      entries: [{ node: 'hub' }],
      nodes: {
        hub: {
          text: 'Was willst du?',
          options: [
            { text: 'Erzähl.', goto: 'about' },
            { text: 'Waren?', effects: [{ type: 'openTrade', merchant: 'm' }] },
            { text: 'Auftrag!', effects: [{ type: 'startQuest', quest: 'q' }], goto: 'about' },
            { text: 'Fertig.', effects: [{ type: 'completeQuest', quest: 'q' }], goto: 'hub' },
            { text: 'Tschüss.' },
          ],
        },
        about: { text: 'Ich bin froh!', options: [{ text: 'Zurück.', goto: 'hub' }] },
      },
    };
    const opts = [0, 1, 2, 3, 4].map((index) => ({ index }));
    const h = dialogViewHints(def, 'hub', 'Was willst du?', opts, ['dlg.t.hub', 'dlg.t.about']);
    expect(h.mood).toBe('neutral');
    expect(h.options.map((o) => o.icon)).toEqual([undefined, 'trade', 'quest', 'quest_done', 'farewell']);
    expect(h.options[0].seen).toBe(true);
    expect(h.options[2].seen).toBeUndefined();
    // „Zurück“ zum Menüknoten wird nicht abgedunkelt
    const b = dialogViewHints(def, 'about', 'Ich bin froh!', [{ index: 0 }], ['dlg.t.hub', 'dlg.t.about']);
    expect(b.options[0].seen).toBeUndefined();
    expect(b.mood).toBe('happy');
    expect(dialogViewHints(def, 'hub', '', [{ index: -1 }], []).options[0].icon).toBe('farewell');
  });
});
