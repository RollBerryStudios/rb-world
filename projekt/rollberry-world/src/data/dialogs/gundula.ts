import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Gundula Zehnt – Zöllnerin im Alten Zollhaus an der Hohensteiner Straße (Version 2.11). Früher Schreiberin im
 * Archiv von Hohenstein; seit der Pass gesperrt ist, zählt sie Wagen, die nicht kommen, und liest alte Schriften.
 * Auftrag q_circle „Die schweigenden Steine“: Sie liest die Abreibung vom Steinkreis (gundula.translated); danach
 * bleibt die Abreibung bei ihr fürs Archiv (Ende archive) oder geht zu Ruprecht (Ende oath, dialogs/ruprecht.ts).
 *
 * Seit 2.16 außerdem: Antwort des Archivs vorlesen (q_reply, gundula.read_reply).
 *
 * Eigene Flags: gundula.translated (Abreibung gelesen), gundula.kept_rubbing (Abreibung behalten),
 * gundula.told_pass (vom Pass erzählt). Liest: met.gundula, q_circle (Status/Stufen), {player}.
 */

const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Gute Wacht, Gundula.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Lass uns über etwas anderes reden.', goto: 'hub' });

const hub = (): DialogOption[] => [
  {
    text: 'Ich habe eine Abreibung vom Steinkreis. Kannst du das lesen?',
    conditions: [{ quest: 'q_circle', status: 'active' }, { hasItem: 'stone_rubbing' }, { notFlag: 'gundula.translated' }],
    effects: [{ type: 'setFlag', flag: 'gundula.translated' }],
    goto: 'circle_read',
  },
  {
    text: 'Noch einmal zur Abreibung vom Steinkreis.',
    conditions: [{ quest: 'q_circle', status: 'active' }, { hasItem: 'stone_rubbing' }, { flag: 'gundula.translated' }],
    goto: 'circle_choice',
  },
  {
    text: 'Ich brauche eine saubere Abschrift des Vertrags. Für den Wald.',
    conditions: [{ quest: 'q_oath', status: 'active' }, { notFlag: 'gundula.gave_copy' }],
    effects: [{ type: 'giveItem', item: 'oath_copy' }, { type: 'setFlag', flag: 'gundula.gave_copy' }],
    goto: 'oath_copy',
  },
  {
    text: 'Marek hat einen Brief aus dem Archiv für dich.',
    conditions: [{ quest: 'q_reply', status: 'active' }, { hasItem: 'archive_letter' }],
    effects: [{ type: 'takeItem', item: 'archive_letter' }, { type: 'setFlag', flag: 'gundula.read_reply' }],
    goto: 'reply_read',
  },
  { text: 'Wen verzollst du hier draußen eigentlich?', goto: 'toll' },
  { text: 'Was liegt hinter dem Pass?', goto: 'pass' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.gundula',
  npc: 'gundula',
  entries: [
    { when: [{ any: [{ notFlag: 'met.gundula' }, { notVisited: 'dlg.gundula.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'surprised',
      text: [
        {
          when: [{ npcAt: 'toll.gate' }],
          text: 'Halt! Zoll! … Verzeihung. Gewohnheit. Du bist seit dem Frühjahr {der Erste, der|die Erste, die} diese Straße nimmt, und du hast nicht einmal einen Wagen. Gundula Zehnt, Zöllnerin Ihrer Gnaden von Hohenstein. Zu verzollen gibt es nichts, also komm ruhig näher.',
        },
        {
          text: 'Besuch! Im Zollhaus! … Verzeihung. Seit dem Frühjahr hat niemand mehr diese Straße genommen. Gundula Zehnt, Zöllnerin Ihrer Gnaden von Hohenstein. Zu verzollen gibt es nichts, also komm ruhig näher.',
        },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ quest: 'q_oath', status: 'completed' }], mood: 'happy', text: 'Hörst du das? Hacken und Schaufeln, oben am Pass. Seit drei Tagen. Der Wegmeister schreibt, der Hang „hält plötzlich“. Ich habe „plötzlich“ unterstrichen und „Wald“ danebengeschrieben.' },
        { when: [{ quest: 'q_circle', status: 'completed' }], mood: 'happy', text: '{Der Vertragsleser|Die Vertragsleserin}! Seit du da warst, sehe ich den Wald mit anderen Augen. Was führt dich her, {player}?' },
        { when: [{ npcAt: 'toll.desk' }, { hour: [18, 24] }], text: 'Um diese Zeit kommt erst recht niemand mehr. Setz dich, die Kerze brennt ohnehin.' },
        { text: 'Kein Wagen, kein Reiter, nur du. Ich trage dich trotzdem ins Buch ein – der Ordnung halber.' },
      ],
      options: hub(),
    },
    hub: {
      text: [{ text: 'Sonst noch etwas? Zeit habe ich mehr, als mir lieb ist.' }],
      options: hub(),
    },
    toll: {
      mood: 'sad',
      text: [
        {
          text: 'Niemanden. Früher kamen hier die Salzwagen aus Hohenstein durch, zwölf am Tag, und jeder zahlte einen Zehnten – daher der Name, nicht umgekehrt. Dann kam der Erdrutsch am Pass. Seitdem führe ich Buch über Rehe, Regen und einen Köhler, der einmal im Monat grüßt.',
        },
      ],
      options: [BACK(), BYE()],
    },
    pass: {
      text: [
        {
          text: 'Hohenstein. Eine richtige Stadt, mit Mauern, einem Archiv und zu vielen Treppen. Ich war dort Schreiberin, bevor man mich „befördert“ hat. Der Pass ist seit dem Frühjahr verschüttet. Die einen sagen, bis zum Herbst sei er frei. Die anderen sagen das jedes Jahr.',
        },
      ],
      options: [
        { text: 'Vermisst du die Stadt?', once: true, effects: [{ type: 'setFlag', flag: 'gundula.told_pass' }], goto: 'pass_miss' },
        BACK(),
        BYE(),
      ],
    },
    pass_miss: {
      mood: 'thinking',
      text: [{ text: 'Das Archiv. Nicht die Leute. Hier draußen liest einem wenigstens niemand über die Schulter. Aber ein altes Schriftstück, an dem ich mir die Zähne ausbeißen kann – dafür würde ich einen Monat Zoll erlassen.' }],
      options: [BACK(), BYE()],
    },
    circle_read: {
      mood: 'surprised',
      text: [
        {
          text: 'Zeig her. … Oh. Das ist Siedlerschrift, die ganz frühe. Zwei Spalten: links die Menschen, rechts – „die unter den Kronen“. Ein Grenzvertrag. „Bis zu diesen Steinen das Feuer und die Axt. Hinter diesen Steinen der Wald, ungezählt. Wer den Kreis hält, dem geht das Feuer nicht aus.“ Unterschrieben von einem Hadmar. Und rechts ein Blattabdruck.',
        },
      ],
      options: [{ text: 'Ein Vertrag mit dem Wald? Was fange ich damit an?', goto: 'circle_choice' }, BYE()],
    },
    circle_choice: {
      mood: 'thinking',
      text: [
        {
          text: 'Zwei Orte kämen in Frage. Im Archiv von Hohenstein wäre das Blatt sicher, und in hundert Jahren könnte es noch jemand lesen – ich lege es zu meinen Büchern, bis der Pass frei ist. Oder du bringst es dem, der am Kreis wohnt und Feuer macht. Der Köhler sollte wissen, was seine Vorfahren versprochen haben.',
        },
      ],
      options: [
        {
          text: 'Behalte es für das Archiv.',
          conditions: [{ quest: 'q_circle', status: 'active' }, { hasItem: 'stone_rubbing' }],
          effects: [{ type: 'takeItem', item: 'stone_rubbing' }, { type: 'setFlag', flag: 'gundula.kept_rubbing' }, { type: 'completeQuest', quest: 'q_circle', ending: 'archive' }],
          goto: 'circle_archive',
        },
        { text: 'Ich bringe es Ruprecht.', goto: 'circle_oath' },
        BYE(),
      ],
    },
    reply_read: {
      mood: 'surprised',
      text: [
        {
          text: 'Drei Siegel! Das Archiv antwortet sonst nur mit einem. … Hör zu. „Ihre Abreibung ist die talseitige Hälfte eines Doppelvertrags. Die bergseitige Hälfte liegt hier, Regal vier, unter ‚Unklares‘. Sie nennt einen zweiten Kreis – jenseits des Passes, oberhalb der Salzstollen. Beide Kreise müssen gehalten werden. Unserer ist seit Menschengedenken eine Schafweide.“ … Ein zweiter Kreis. Und niemand hält ihn. Das muss die am Steinkreis erfahren, {player}. Von dir – mich lässt sie stehen wie einen Schlagbaum.',
        },
      ],
      options: [BACK(), BYE()],
    },
    oath_copy: {
      mood: 'surprised',
      text: [{ text: 'Für den Wald. Du sagst das, als wäre es eine Amtsstelle. … Ich habe den Text ohnehin dreimal abgeschrieben, einmal davon schön. Hier, das schöne Blatt. Und wenn dort wirklich jemand steht, der dabei war: Frag, ob Hadmar links oder rechts unterschrieben hat. Das lässt mir keine Ruhe.' }],
      options: [BACK(), BYE()],
    },
    circle_archive: {
      mood: 'happy',
      text: [{ text: 'Dann bekommt es Nummer eins im Verzeichnis des Zollhauses. Hier – der Zoll von zwölf Salzwagen, die nie gekommen sind. Irgendwofür muss die Kasse ja gut sein.' }],
      options: [BACK(), BYE()],
    },
    circle_oath: {
      text: [{ text: 'Gut. Lies ihm den Satz mit dem Feuer zweimal vor. Köhler hören beim ersten Mal nur das Knacken.' }],
      options: [BACK(), BYE()],
    },
  },
};
