import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Marek Salzfuhr – Salzfuhrmann aus Hohenstein (Version 2.13). Der erste Wagen, der nach der Erneuerung des
 * Grenzvertrags (q_oath) wieder über den Pass kommt; steht mit seiner Ware am Alten Zollhaus und handelt.
 *
 * Auftrag q_salt „Salz für das Tal“ (Version 2.15): Bestellungen von Thorgrim, Mirella und Elinor einholen
 * (dialogs/mainStory.ts); danach Fuhrmannspreise (marek.grateful, merchants.ts).
 *
 * Eigene Flags: marek.orders_reported, marek.grateful, marek.told_city (von Hohenstein erzählt), marek.told_pass (vom Pass erzählt).
 * Liest: met.marek, ilvara.yielded, {player}.
 */

const BYE = (): DialogOption => ({ text: 'Gute Fahrt, Marek.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Zeig mir, was du geladen hast.', effects: [{ type: 'openTrade', merchant: 'merchant.salt' }] },
  {
    text: 'Was bringen die nächsten Wagen ins Tal?',
    conditions: [{ quest: 'q_salt', status: 'notStarted' }],
    goto: 'salt_offer',
  },
  {
    text: 'Ich habe die Bestellungen aus dem Dorf.',
    conditions: [{ quest: 'q_salt', status: 'active' }, { flag: 'thorgrim.salt_order' }, { flag: 'mirella.salt_order' }, { flag: 'elinor.salt_order' }],
    effects: [{ type: 'setFlag', flag: 'marek.orders_reported' }, { type: 'setFlag', flag: 'marek.grateful' }, { type: 'completeQuest', quest: 'q_salt', ending: 'default' }],
    goto: 'salt_done',
  },
  {
    text: 'Gibt es Nachricht aus Hohenstein?',
    conditions: [{ quest: 'q_salt', status: 'completed' }, { quest: 'q_reply', status: 'notStarted' }],
    effects: [{ type: 'startQuest', quest: 'q_reply' }, { type: 'giveItem', item: 'archive_letter' }],
    goto: 'reply_start',
  },
  { text: 'Wie sieht es oben am Pass aus?', goto: 'pass' },
  { text: 'Erzähl mir von Hohenstein.', goto: 'city' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.marek',
  npc: 'marek',
  entries: [
    { when: [{ any: [{ notFlag: 'met.marek' }, { notVisited: 'dlg.marek.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'happy',
      text: [
        {
          when: [{ npcAt: 'toll.cart' }],
          text: 'Ha! Ein Kunde, und ich habe noch nicht einmal abgeschirrt! Marek Salzfuhr, erster Wagen über den Pass seit dem Frühjahr. Die Zöllnerin hat geweint, als sie mich sah – und dann hat sie mir den Zehnten abgenommen, auf den Pfennig. Salz, Wurst, Brezeln, Seil: Sag an.',
        },
        {
          text: 'Ha! Ein Kunde! Marek Salzfuhr, erster Wagen über den Pass seit dem Frühjahr. Die Zöllnerin hat geweint, als sie mich sah – und dann hat sie mir den Zehnten abgenommen, auf den Pfennig. Salz, Wurst, Brezeln, Seil: Sag an.',
        },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ npcAt: 'toll.floor' }], text: 'Die Zöllnerin lässt mich am Kamin schlafen. Dafür muss ich mir das ganze Zollbuch anhören. Ein fairer Handel? Ich bin mir nicht sicher.' },
        { text: 'Da ist ja mein bester Kunde im ganzen Tal. Zugegeben: Viele gibt es noch nicht.' },
      ],
      options: hub(),
    },
    hub: {
      text: [{ text: 'Sonst noch etwas? Der Wagen ist voll, die Zeit auch.' }],
      options: hub(),
    },
    salt_offer: {
      mood: 'thinking',
      text: [
        {
          text: 'Gute Frage, und genau mein Kummer. Ein halbes Jahr war die Straße zu – ich weiß nicht mehr, was das Tal braucht. Lade ich Speisesalz und sie wollen Härtesalz, fahre ich umsonst. Du kennst die Leute im Dorf. Frag den Schmied, die Kräuterfrau und die Priesterin, was sie haben wollen, und ich sage es oben den anderen Fuhrleuten.',
        },
      ],
      options: [
        {
          text: 'Ich frage im Dorf nach.',
          conditions: [{ quest: 'q_salt', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_salt' }],
          goto: 'salt_accept',
        },
        BACK(),
        BYE(),
      ],
    },
    salt_accept: {
      mood: 'happy',
      text: [{ text: 'Das ist ein Wort. Drei Bestellungen, und ich schreibe sie mit Kreide an die Bordwand, damit ich sie über den Pass nicht vergesse. Für dich gibt es danach Fuhrmannspreise – die bekommt sonst nur, wer mit anschiebt.' }],
      options: [BACK(), BYE()],
    },
    salt_done: {
      mood: 'happy',
      text: [{ text: 'Härtesalz für die Esse, grobes Salz für die Kräuter, feines weißes für den Tempel. Da hätte ich dreimal falsch geladen. … So, steht an der Bordwand. Und ab heute zahlst du bei mir, was ein Fuhrmann zahlt. Wer dem Tal die Straße zurückgibt und mir die Kundschaft, der feilscht nicht mehr.' }],
      options: [BACK(), BYE()],
    },
    reply_start: {
      mood: 'worried',
      text: [{ text: 'Und ob. Ein Fuhrmann von oben hat mir das hier zugesteckt: Antwort vom Archiv, für die Zöllnerin. Dick wie ein Brotlaib, drei Siegel. Tu mir den Gefallen und gib du es ihr. Als ich ihr den letzten Brief gebracht habe, hat sie mich zwei Stunden lang nach der Tintenfarbe gefragt.' }],
      options: [BACK(), BYE()],
    },
    pass: {
      mood: 'thinking',
      text: [
        {
          when: [{ flag: 'ilvara.yielded' }],
          text: 'Das glaubt mir in Hohenstein keiner. Wo im Frühjahr Geröll lag, stehen junge Eichen, hüfthoch, als wären sie drei Jahre alt. Der Wegmeister hat seine Schaufel angesehen und dann den Hang, und dann hat er die Schaufel weggelegt. Der Weg ist frei, und zwar gründlicher, als ihn Menschen freibekommen.',
        },
        {
          text: 'Der Hang hält. Einfach so. Ein halbes Jahr rutscht er jedem nach, der eine Schaufel hineinsteckt, und dann eines Morgens steht er wie gemauert. Der Wegmeister sagt „Glück“. Die Zöllnerin sagt „Wald“. Ich sage: Hauptsache, die Achse hält.',
        },
      ],
      options: [
        { text: 'Kommen noch mehr Wagen?', once: true, effects: [{ type: 'setFlag', flag: 'marek.told_pass' }], goto: 'pass_more' },
        BACK(),
        BYE(),
      ],
    },
    pass_more: {
      mood: 'happy',
      text: [{ text: 'Sobald ich heil zurück bin und es erzähle. Drei Fuhrleute warten oben in der Herberge und spielen seit Wochen Karten um Salz, das sie nicht ausliefern können. Bis zum Winter ist das hier wieder eine Straße.' }],
      options: [BACK(), BYE()],
    },
    city: {
      text: [
        {
          text: 'Eine Stadt auf einem Salzstock. Unten die Stollen, oben die Siedehäuser, ganz oben Ihre Gnaden, die von beidem lebt. Alles schmeckt nach Salz: das Brot, die Luft, die Leute. Und mittendrin das Archiv – ein Turm voller Papier, in dem angeblich jeder Vertrag liegt, den das Land je geschlossen hat.',
        },
      ],
      options: [
        { text: 'Jeder Vertrag? Auch einer mit dem Wald?', once: true, effects: [{ type: 'setFlag', flag: 'marek.told_city' }], goto: 'city_archive' },
        BACK(),
        BYE(),
      ],
    },
    city_archive: {
      mood: 'surprised',
      text: [{ text: 'Mit dem … Du redest wie die Zöllnerin. Die hat mir einen versiegelten Brief ans Archiv mitgegeben, so dick wie mein Daumen. „Nummer eins“, hat sie gesagt. Ich frage nicht. Ich fahre Salz.' }],
      options: [BACK(), BYE()],
    },
  },
};
