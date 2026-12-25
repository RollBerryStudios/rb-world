import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Alma Heidschnuck – Schäferin im Weiler Lindenbruch (Version 2.18). Tagsüber bei der Herde auf der Weide.
 * Auftrag q_wool: Die Glocke des Leithammels ist verloren; wer sie bringt, bekommt drei Vliese für Hilde.
 *
 * Eigene Flags: alma.bell_returned (Glocke zurück, Wolle gegeben), alma.told_sheep (von den Schafen erzählt).
 * Liest: met.alma, q_wool (Status/Stufen), {player}.
 */

/** bei der Herde auf der Weide (Version 2.24: was die Herde voraussetzt, gilt nur dort) */
const AT_MEADOW: Condition = { npcAt: 'hamlet.meadow*' };
const BYE = (): DialogOption => ({ text: 'Mach’s gut, Alma.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  {
    text: 'Ich habe die Glocke deines Leithammels gefunden.',
    conditions: [{ quest: 'q_wool', status: 'active' }, { hasItem: 'sheep_bell' }, { notFlag: 'alma.bell_returned' }],
    effects: [{ type: 'takeItem', item: 'sheep_bell' }, { type: 'giveItem', item: 'fleece', qty: 3 }, { type: 'setFlag', flag: 'alma.bell_returned' }],
    goto: 'bell_back',
  },
  { text: 'Wo könnte der Hammel die Glocke verloren haben?', conditions: [{ quest: 'q_wool', status: 'active' }, { notFlag: 'alma.bell_returned' }], goto: 'bell_hint' },
  { text: 'Kennst du jedes deiner Schafe?', goto: 'sheep' },
  { text: 'Wie wird das Wetter?', goto: 'weather' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.alma',
  npc: 'alma',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.alma' }, { notVisited: 'dlg.alma.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'neutral',
      text: [{ when: [AT_MEADOW], text: '(Sie hebt eine Hand, ohne die Herde aus den Augen zu lassen.) Komm ruhig näher – nur langsam. Wenn einer rennt, rennen sie auch, und dann laufe ich bis zum Abend. Ich bin Alma. Das da sind Wolke, Distel, Hinkebein, die Graue, die andere Graue und Hadmar. Hadmar ist der Hammel. Er führt, wenn er Lust hat.' }, { text: 'Ich bin Alma. Schäferin, hier in Lindenbruch. Sechs Schafe auf der Weide hinter dem Weiler, und Hadmar, der Hammel, der führt, wenn er Lust hat. Was gibt es?' }],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ flag: 'alma.bell_returned' }, AT_MEADOW], mood: 'happy', text: 'Hörst du ihn? Bim, bim. Jetzt weiß ich wieder, wo die Herde ist, ohne hinzusehen. Das ist der halbe Beruf.' },
        { when: [{ npcAt: 'shepherd.hearth' }], text: 'Die Schafe schlafen. Ich auch gleich. Was gibt es?' },
        { when: [AT_MEADOW], text: 'Du wieder. Langsam, ja? Distel ist heute schreckhaft.' },
        { text: 'Du wieder. Was gibt es?' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Noch etwas? Die Schafe haben Zeit. Ich auch.' }], options: hub() },
    bell_hint: {
      text: [{ text: 'Am Schlehenhag westlich der Weide, Richtung Westhain. Hadmar springt über den Zaun und reibt sich dort an den Dornen. Ich habe dreimal gesucht, aber ich kann nicht suchen und sechs Schafe zusammenhalten. Rotes Lederband. Messing.' }],
      options: [BACK(), BYE()],
    },
    bell_back: {
      mood: 'happy',
      text: [
        { when: [AT_MEADOW], text: 'Meine Glocke! Die hat mein Großvater gegossen. … Komm her, Hadmar. So. Hörst du? Jetzt hören sie alle wieder. Hier – drei Vliese, die wollte Hilde schon vor zwei Wochen haben. Sag ihr, das Warten war nicht meine Schuld. Sag ihr, es war Hadmars.' },
        // nicht bei der Herde (Mittag im Hof, abends in der Hütte, unterwegs): Der Leithammel steht nicht daneben
        { text: 'Meine Glocke! Die hat mein Großvater gegossen. … Sobald ich wieder bei der Herde bin, hängt sie an Hadmars Hals – dann hören sie alle wieder. Hier – drei Vliese, die wollte Hilde schon vor zwei Wochen haben. Sag ihr, das Warten war nicht meine Schuld. Sag ihr, es war Hadmars.' },
      ],
      options: [BACK(), BYE()],
    },
    sheep: {
      text: [{ text: 'Am Gang. Wolke trippelt, Distel springt, Hinkebein – na ja. Die beiden Grauen verwechsle ich selbst, deshalb heißen sie so. Und Hadmar erkennt man daran, dass er dort steht, wo man ihn nicht haben will.' }],
      options: [
        { text: 'Warum heißt der Hammel Hadmar?', once: true, effects: [{ type: 'setFlag', flag: 'alma.told_sheep' }], goto: 'sheep_name' },
        BACK(),
        BYE(),
      ],
    },
    sheep_name: {
      mood: 'smug',
      text: [{ text: 'Nach dem Dorfgründer. Der soll auch überall zuerst hingegangen sein und dann so getan haben, als wäre es sein Einfall gewesen. Sag das nicht dem Vorsteher.' }],
      options: [BACK(), BYE()],
    },
    weather: {
      text: [
        { when: [{ hour: [5, 9] }], text: 'Morgentau bis an die Knöchel, und die Schafe fressen trotzdem. Dann wird es ein heller Tag. Fressen sie nicht, bleib im Haus.' },
        { text: 'Sieh sie dir an. Liegen sie, bleibt es trocken. Stellen sie sich mit dem Hintern zum Wind, hol deinen Umhang. Stehen sie am Zaun zusammen, hol zwei.' },
      ],
      options: [BACK(), BYE()],
    },
  },
};
