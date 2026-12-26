/**
 * Hinweise beim ersten Mal (gängige Praxis: kontextbezogene Einführung statt Lehrtext vorab). Jeder Hinweis erscheint
 * einmal je Spielstand – genau in dem Moment, in dem er gebraucht wird – und wird als Flag `hint.<id>` gespeichert.
 * Abschaltbar über die Einstellung „Tipps anzeigen“. Reine Logik ohne Oberfläche (getestet in tests/quickwins2).
 */
import { keyOf } from './keymap';
export interface HintContext {
  /** Sekunden im laufenden Spiel seit dem Start bzw. Laden */
  playSeconds: number;
  /** Interaktionshinweis sichtbar / gesperrt */
  prompt: boolean;
  promptLocked: boolean;
  noticed: boolean;
  hpFraction: number;
  hasPotion: boolean;
  levelUpReady: boolean;
  overloaded: boolean;
  cursed: boolean;
  night: boolean;
  exterior: boolean;
  /** aktive Aufträge außer dem Einstieg */
  activeQuests: number;
}

export interface HintDef {
  id: string;
  /** höhere Werte zuerst (Gefahr vor Komfort) */
  priority: number;
  when: (c: HintContext) => boolean;
  text: (c: HintContext) => string;
}

export const HINTS: HintDef[] = [
  {
    id: 'noticed',
    priority: 100,
    when: (c) => c.noticed,
    text: () => `Bemerkt! Lauf weg, schleich dich davon (${keyOf('sneak')}) oder setz deine Fähigkeit ein (Taste 1). Getötet wird niemand – fällt dein Leben auf null, erwachst du im Tempel.`,
  },
  {
    id: 'low_hp',
    priority: 90,
    when: (c) => c.hpFraction < 0.45 && !c.noticed,
    text: (c) => (c.hasPotion ? 'Wenig Leben: Q trinkt einen Heiltrank. Eine Nacht im Goldenen Krug oder der Tempel heilen ebenfalls.' : 'Wenig Leben: Ruh dich im Goldenen Krug aus oder lass dich im Tempel heilen. Heiltränke gibt es bei Oswin und Mirella.'),
  },
  {
    id: 'levelup',
    priority: 80,
    when: (c) => c.levelUpReady && !c.noticed,
    text: () => 'Stufenaufstieg bereit: Drücke L, wähle einen Wert, der wächst – und schau, was du Neues lernst.',
  },
  {
    id: 'cursed',
    priority: 75,
    when: (c) => c.cursed,
    text: () => 'Verflucht: Der Fluch zehrt an deinem Leben. Schwester Elinor im Tempel oder ein Reinigungstrank heben ihn auf.',
  },
  {
    id: 'locked',
    priority: 70,
    when: (c) => c.promptLocked,
    text: () => 'Gesperrt? Der Hinweis nennt den Grund. Jede Hürde hat auch einen anderen Weg: Gold, einen Gegenstand, einen Umweg oder die Hilfe eines Bewohners.',
  },
  {
    id: 'interact',
    priority: 60,
    when: (c) => c.prompt && !c.promptLocked,
    text: () => `Mit ${keyOf('interact')} oder Linksklick sprichst du Leute an, öffnest Türen und Truhen und hebst Dinge auf.`,
  },
  {
    id: 'quests',
    priority: 50,
    when: (c) => c.activeQuests > 0,
    text: () => `Deine Aufträge stehen im Tagebuch (${keyOf('journal')}). Den Weg zum Ziel zeigen die Raute auf der Übersichtskarte und die Karte (${keyOf('map')}).`,
  },
  {
    id: 'overloaded',
    priority: 45,
    when: (c) => c.overloaded,
    text: () => `Überladen: Du kommst nur langsam voran. Verkaufe etwas oder lege es im Inventar (${keyOf('inventory')}) ab.`,
  },
  {
    id: 'night',
    priority: 30,
    when: (c) => c.night && c.exterior,
    text: () => 'Nachts bleibst du länger unbemerkt – eine brennende Fackel verrät dich allerdings früher.',
  },
  {
    id: 'controls',
    priority: 10,
    when: (c) => c.playSeconds > 8,
    text: () => `Bewegen mit ${keyOf('forward')} ${keyOf('left')} ${keyOf('back')} ${keyOf('right')}, Kamera mit gedrückter Maustaste, Rennen mit ${keyOf('run')}. Alle Tasten zeigt F1; ändern kannst du sie in den Einstellungen.`,
  },
];

/** Abstand zwischen zwei Hinweisen (s) – nie mehrere auf einmal */
export const HINT_GAP_SEC = 14;

/** Nächster fälliger Hinweis (noch nicht gezeigt, Bedingung erfüllt, höchste Priorität) */
export function nextHint(seen: (id: string) => boolean, c: HintContext): HintDef | null {
  let best: HintDef | null = null;
  for (const h of HINTS) {
    if (seen(h.id) || !h.when(c)) continue;
    if (!best || h.priority > best.priority) best = h;
  }
  return best;
}
