import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Hilde Garnweber – Weberin im Weiler Lindenbruch an der Weststraße (Version 2.18). Geht jeden Vormittag mit ihren
 * Tuchen zum Markt von Eichenfurt. Auftrag q_wool „Wolle für den Winter“: Ihr fehlt Wolle, weil Almas Herde sich
 * verläuft; mit der Wolle webt sie einen Umhang.
 *
 * q_milo „Der zweite Vorschlag“ (Version 2.20): Hilde will erst Steinsalz, dann webt sie Brakks Tragriemen (hilde.strap_asked).
 *
 * Eigene Flags: hilde.wool_delivered (Wolle gebracht, schließt q_wool ab), hilde.told_loom (vom Webstuhl erzählt).
 * Liest: met.hilde, q_wool (Status/Stufen), {player}.
 */

/** am Webstuhl in Lindenbruch bzw. am Tuchstand auf dem Markt (Version 2.24) */
const AT_LOOM: Condition = { npcAt: 'weaver.wheel' };
const AT_MARKET: Condition = { npcAt: 'market.stall2' };
const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Gutes Garn, Hilde.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Milo schickt mich wegen eines Tragriemens für Brakk.', conditions: [{ quest: 'q_milo', stage: ['hilde'] }], effects: [{ type: 'setFlag', flag: 'hilde.strap_asked' }], goto: 'strap' },
  { text: 'Wie laufen die Geschäfte mit dem Tuch?', conditions: [{ quest: 'q_wool', status: 'notStarted' }], goto: 'wool_offer' },
  {
    text: 'Hier ist Wolle von Almas Herde.',
    conditions: [{ quest: 'q_wool', status: 'active' }, { hasItem: 'fleece', count: 3 }, { flag: 'alma.bell_returned' }],
    effects: [{ type: 'takeItem', item: 'fleece', qty: 3 }, { type: 'setFlag', flag: 'hilde.wool_delivered' }, { type: 'completeQuest', quest: 'q_wool', ending: 'default' }],
    goto: 'wool_done',
  },
  { text: 'Was webst du alles?', goto: 'loom' },
  { text: 'Wie lebt es sich im Weiler?', goto: 'hamlet' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.hilde',
  npc: 'hilde',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.hilde' }, { notVisited: 'dlg.hilde.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'happy',
      text: [
        { when: [AT_LOOM], text: 'Oh, Besuch! Fass ruhig an, das ist Lindenbrucher Tuch – zweimal gewalkt, hält dreißig Winter. Hilde Garnweber. Wenn du mich hier nicht findest, stehe ich auf dem Markt von Eichenfurt und lasse mir von Oswin erklären, dass Wolle aus der Stadt billiger sei.' },
        { when: [AT_MARKET], text: 'Lindenbrucher Tuch! Fass ruhig an – zweimal gewalkt, hält dreißig Winter. Hilde Garnweber. Vormittags stehe ich hier am Tuchstand, sonst sitze ich am Webstuhl in Lindenbruch, die Weststraße hinaus.' },
        { text: 'Hilde Garnweber, Weberin aus Lindenbruch. Vormittags stehe ich am Tuchstand auf dem Markt von Eichenfurt, sonst sitze ich am Webstuhl im Weiler an der Weststraße. Mein Tuch ist zweimal gewalkt und hält dreißig Winter.' },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ quest: 'q_wool', status: 'completed' }], mood: 'happy', text: 'Na, hält er warm? Wenn der Umhang kratzt, hast du ihn falsch herum an – oder Alma hat wieder den alten Bock geschoren.' },
        { when: [AT_MARKET], text: 'Markttag ist jeden Tag, wenn man Tuch zu verkaufen hat. Schau dich um, {player}.' },
        { when: [{ npcAt: 'weaver.table' }], text: 'Abends zähle ich Fäden statt Schafe. Hilft genauso gut beim Einschlafen.' },
        { when: [AT_LOOM], text: 'Da bist du ja wieder. Tritt ein, aber nicht auf die Kettfäden.' },
        { text: 'Da bist du ja wieder, {player}. Was gibt es?' },
      ],
      options: hub(),
    },
    hub: { text: [{ when: [AT_LOOM], text: 'Sonst noch etwas? Meine Hände reden ohnehin weiter, wenn der Mund Pause hat.' }, { text: 'Sonst noch etwas?' }], options: hub() },
    wool_offer: {
      mood: 'worried',
      text: [{ text: 'Schlecht. Der Webstuhl steht seit zwei Wochen still: Alma bringt mir keine Wolle mehr – sie läuft den ganzen Tag ihren Schafen hinterher, seit der Leithammel seine Glocke verloren hat. Ohne Glocke hört die Herde nicht, wo er ist, und verläuft sich bis an den Westhain. Finde die Glocke, dann schert Alma wieder, und ich webe dir zum Dank etwas, das dich über den Winter bringt.' }],
      options: [
        { text: 'Ich suche die Glocke.', conditions: [{ quest: 'q_wool', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_wool' }], goto: 'wool_accept' },
        BACK(),
        BYE(),
      ],
    },
    wool_accept: {
      text: [{ text: 'Such am Schlehenhag westlich der Weide, Richtung Westhain. Messing, faustgroß, an einem roten Lederband. Und geh langsam – Schafe rennen nur weg, wenn man es eilig hat.' }],
      options: [BACK(), BYE()],
    },
    wool_done: {
      mood: 'happy',
      text: [{ text: 'Drei Vliese, sauber geschoren! Riech mal – so riecht ein Winter, der einem nichts anhaben kann. … Hier. Den habe ich fertig liegen, seit ich wusste, dass du losgehst: Lindenbrucher Wolle, zweimal gewalkt. Trag ihn, bis er dir gehört.' }],
      options: [BACK(), BYE()],
    },
    loom: {
      text: [{ text: 'Tuch für das halbe Tal. Die Mäntel der Brückenwache, die Schürzen im Goldenen Krug, das Altartuch im Tempel – alles von meinem Webstuhl. Meine Mutter hat ihn gebaut, mein Großvater hat ihn verflucht, weil er nachts klappert.' }],
      options: [
        { text: 'Klappert er wirklich von allein?', once: true, effects: [{ type: 'setFlag', flag: 'hilde.told_loom' }], goto: 'loom_night' },
        BACK(),
        BYE(),
      ],
    },
    loom_night: {
      mood: 'smug',
      text: [{ text: 'Wenn der Wind von Westen kommt, ja. Die Leute im Dorf sagen, es sei meine Mutter, die nachsieht, ob ich ordentlich arbeite. Ich sage: Es ist ein loses Brett. Aber ich repariere es nicht.' }],
      options: [BACK(), BYE()],
    },
    hamlet: {
      text: [{ text: 'Ruhig. Zwei Häuser, eine Linde, sechs Schafe und mehr Hühner, als gut für uns ist. Wer Lärm will, geht ins Dorf. Wer seine Ruhe will, geht zu Alma auf die Weide – die redet nur mit ihren Schafen, und die antworten selten.' }],
      options: [BACK(), BYE()],
    },
    strap: {
      text: [{ text: 'Für den Kiepenkerl? Den webe ich ihm, dreifach gezwirnt, den reißt kein Ochse. Aber ich brauche Steinsalz für das Färbebad, und zwar vorher – mit leerem Bottich fange ich nicht an. Sag das dem kleinen Schwarzhaarigen. Und sag ihm, er soll mir nicht wieder mit „außen herum“ kommen. … Na gut. Er darf. Bisher ist dabei immer etwas herausgekommen.' }],
      options: [BACK(), BYE()],
    },
  },
};
