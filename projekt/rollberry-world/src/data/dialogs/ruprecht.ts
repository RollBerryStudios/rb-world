import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Ruprecht Schwarzhand – Köhler am Rand des Südforsts (Version 2.10). Brennt die Holzkohle für Thorgrims Esse,
 * redet wenig, hört den Meiler atmen. Auftrag q_coal „Kalter Meiler“: drei Zunderschwämme sammeln, den Meiler neu
 * entzünden (Welt-Aktion chk.kiln setzt q_coal.lit), Bescheid sagen.
 *
 * Seit 2.11 außerdem: Start von q_circle (Kohlestift) und Ende „oath“ (ruprecht.got_rubbing), Start von q_delivery.
 *
 * Eigene Flags: ruprecht.kiln_reported (Meiler gemeldet, schließt q_coal ab), ruprecht.told_craft (vom Handwerk erzählt), ruprecht.told_forest (vom Südforst erzählt).
 * Liest: met.ruprecht, q_coal (Status/Stufen), q_coal.lit, {player}.
 */

/** draußen am Meiler (Version 2.24: Warnungen vor dem Meiler gelten nur dort, nicht in der Hütte) */
const AT_KILN: Condition = { npcAt: 'koehler.kiln' };
const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Gutes Feuer, Ruprecht.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Lass uns über etwas anderes reden.', goto: 'hub' });

const hub = (): DialogOption[] => [
  {
    text: 'Dein Meiler raucht nicht. Stimmt etwas nicht?',
    conditions: [{ quest: 'q_coal', status: 'notStarted' }],
    goto: 'quest_offer',
  },
  {
    text: 'Wo finde ich den Zunderschwamm noch gleich?',
    conditions: [{ quest: 'q_coal', status: 'active' }, { quest: 'q_coal', stage: ['gather'] }],
    goto: 'quest_hint',
  },
  {
    text: 'Ich habe drei Zunderschwämme. Was nun?',
    conditions: [{ quest: 'q_coal', status: 'active' }, { quest: 'q_coal', stage: ['light'] }, { notFlag: 'q_coal.lit' }],
    goto: 'quest_light',
  },
  {
    text: 'Der Meiler zieht wieder.',
    conditions: [{ quest: 'q_coal', status: 'active' }, { flag: 'q_coal.lit' }],
    effects: [{ type: 'setFlag', flag: 'ruprecht.kiln_reported' }, { type: 'completeQuest', quest: 'q_coal', ending: 'default' }],
    goto: 'quest_done',
  },
  {
    text: 'Die Steine tragen einen Vertrag. Hör zu, was darin steht.',
    conditions: [{ quest: 'q_circle', status: 'active' }, { hasItem: 'stone_rubbing' }, { flag: 'gundula.translated' }],
    effects: [{ type: 'takeItem', item: 'stone_rubbing' }, { type: 'setFlag', flag: 'ruprecht.got_rubbing' }, { type: 'completeQuest', quest: 'q_circle', ending: 'oath' }],
    goto: 'circle_oath',
  },
  {
    text: 'Der Wald verlangt Glut aus deinem Meiler – für den Vertrag.',
    conditions: [{ quest: 'q_oath', status: 'active' }, { quest: 'q_coal', status: 'completed' }, { notFlag: 'ruprecht.gave_ember' }],
    effects: [{ type: 'giveItem', item: 'ember_pot' }, { type: 'setFlag', flag: 'ruprecht.gave_ember' }],
    goto: 'oath_ember',
  },
  {
    text: 'Der Wald verlangt Glut aus deinem Meiler – für den Vertrag.',
    conditions: [{ quest: 'q_oath', status: 'active' }, { quest: 'q_coal', status: ['notStarted', 'active'] }],
    goto: 'oath_cold',
  },
  {
    text: 'Kann ich noch etwas für dich tun?',
    conditions: [{ quest: 'q_coal', status: 'completed' }, { quest: 'q_delivery', status: 'notStarted' }],
    goto: 'delivery_offer',
  },
  { text: 'Wie wird aus Holz eigentlich Kohle?', goto: 'craft' },
  { text: 'Du lebst hier ganz allein am Wald?', goto: 'forest' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.ruprecht',
  npc: 'ruprecht',
  entries: [
    { when: [{ any: [{ notFlag: 'met.ruprecht' }, { notVisited: 'dlg.ruprecht.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'neutral',
      text: [
        {
          when: [AT_KILN],
          text: 'Bleib auf dem Weg, da drüben ist der Boden heiß. … Na ja. Wäre er, wenn der Meiler brennen würde. Ruprecht. Köhler. Wenn du Kohle willst: Die geht an den Schmied, und der wartet schon länger darauf, als ihm lieb ist.',
        },
        {
          text: 'Besuch. Kommt selten vor. Ruprecht. Köhler. Wenn du Kohle willst: Die geht an den Schmied, und der wartet schon länger darauf, als ihm lieb ist.',
        },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ quest: 'q_oath', status: 'completed' }], mood: 'happy', text: 'Ich war oben, {player}. Mit der Bürste. Das Knie hat geschimpft, aber die Steine sind sauber. Mein Vater würde sagen: Na endlich.' },
        { when: [{ flag: 'gundula.translated' }, { quest: 'q_oath', status: 'notStarted' }], mood: 'worried', text: 'Seit jemand die Steine gelesen hat, steht abends eine zwischen ihnen. Keine von uns. Sie tut nichts. Sie wartet. Geh du hin – ich nicht.' },
        { when: [{ quest: 'q_coal', status: 'completed' }], mood: 'happy', text: 'Hörst du das? Nichts. So muss ein Meiler klingen. Setz dich, {player}, das Feuer macht seine Arbeit allein.' },
        { when: [{ flag: 'q_coal.lit' }], mood: 'surprised', text: 'Ich rieche es bis hierher. Rauch. Weißer Rauch. Sag, dass ich mir das nicht einbilde.' },
        { when: [{ hour: [21, 24] }], text: 'Spät unterwegs. Ich schlafe wenig – ein Meiler will auch nachts jemanden, der hinhört.' },
        { when: [AT_KILN], text: 'Du wieder. Bleib vom Meiler weg, wenn du nicht weißt, wo man hintritt.' },
        { text: 'Du wieder. Was gibt es?' },
      ],
      options: hub(),
    },
    hub: {
      text: [{ text: 'Sonst noch etwas? Ich rede nicht viel, aber ich höre zu.' }],
      options: hub(),
    },
    quest_offer: {
      mood: 'worried',
      text: [
        {
          text: 'Drei Nächte hintereinander ist er mir ausgegangen. Nasser Sommer, nasses Holz, und der Zündschacht zieht Wasser. Mit Stroh und Kienspan bekomme ich ihn nicht mehr an. Was ich brauche, ist Zunderschwamm – der graue Pilz an den Birken im Südforst. Drei Stück. Aber mein Knie macht den Hang nicht mehr mit.',
        },
      ],
      options: [
        {
          text: 'Ich hole dir den Zunderschwamm.',
          effects: [{ type: 'startQuest', quest: 'q_coal' }],
          goto: 'quest_accept',
        },
        { text: 'Und wenn der Meiler kalt bleibt?', goto: 'quest_stakes' },
        BACK(),
        BYE(),
      ],
    },
    quest_stakes: {
      mood: 'sad',
      text: [
        {
          text: 'Dann schmiedet Thorgrim mit dem, was er noch im Keller hat, und danach gar nicht mehr. Keine Hufeisen, keine Pflugscharen, keine Nägel. Ein Dorf merkt erst, was ein Köhler tut, wenn er nichts mehr tut.',
        },
      ],
      options: [
        {
          text: 'Dann hole ich den Zunderschwamm.',
          conditions: [{ quest: 'q_coal', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_coal' }],
          goto: 'quest_accept',
        },
        BACK(),
        BYE(),
      ],
    },
    quest_accept: {
      mood: 'neutral',
      text: [
        {
          text: 'Gut. Geh den Hang hinter der Hütte hinunter, bis die Birken anfangen. Der Pilz sitzt am Stamm wie ein grauer Pferdehuf – brich ihn ab, schneid ihn nicht. Drei Stück, dann zeige ich dir den Zündschacht.',
        },
      ],
      options: [BACK(), BYE()],
    },
    quest_hint: {
      text: [
        {
          text: 'Südlich von hier, wo der Forst beginnt. Nur an Birken, nie an Eichen. Grau, hart, hufförmig. Wenn du fünf findest, nimm trotzdem nur, was du brauchst – der Wald merkt sich so etwas.',
        },
      ],
      options: [BACK(), BYE()],
    },
    quest_light: {
      mood: 'thinking',
      text: [
        {
          text: 'Drei. Gute Stücke. Dann geh zum Meiler, zur Luke auf der Windseite – das ist der Zündschacht. Stopf den Schwamm tief hinein und schlag Funken, bis er glimmt. Dann warten. Ein Meiler lässt sich nicht hetzen.',
        },
      ],
      options: [BACK(), BYE()],
    },
    quest_done: {
      mood: 'happy',
      text: [
        {
          text: 'Weißer Rauch, dünn und gerade. Er zieht. … Ich sage das nicht oft: danke, {player}. Hier, das ist nicht viel, aber ehrlich verdient. Und die Fackeln sind von mir gewickelt – die gehen nicht aus, wenn es darauf ankommt. In einer Woche hat Thorgrim seine Kohle.',
        },
      ],
      options: [BACK(), BYE()],
    },
    craft: {
      text: [
        {
          text: 'Man schichtet Buchenscheite um einen Schacht, dicht an dicht, und deckt alles mit Gras und Erde zu. Dann zündet man innen an und lässt fast keine Luft hinein. Das Holz darf nicht brennen – es soll nur schwitzen, bis nichts mehr übrig ist als das Schwarze. Zehn Tage. Wer in der Zeit einschläft, hat am Morgen Asche.',
        },
      ],
      options: [
        { text: 'Und woran merkst du, dass er fertig ist?', once: true, effects: [{ type: 'setFlag', flag: 'ruprecht.told_craft' }], goto: 'craft_done' },
        BACK(),
        BYE(),
      ],
    },
    craft_done: {
      mood: 'smug',
      text: [{ text: 'Am Rauch. Erst weiß und nass, dann gelb, dann blau und fast unsichtbar. Blau heißt: zumachen und warten. Das steht in keinem Buch. Das hat mir mein Vater auf den Hinterkopf geschrieben.' }],
      options: [BACK(), BYE()],
    },
    forest: {
      text: [
        {
          text: 'Allein ist man hier nicht. Nachts kommen die Rehe bis an die Hütte, weil der Boden warm ist. Und weiter drinnen im Südforst, auf dem Hügel, steht etwas, das älter ist als das Dorf. Ich gehe da nicht hin. Mein Vater ging da auch nicht hin.',
        },
      ],
      options: [
        { text: 'Was steht dort auf dem Hügel?', effects: [{ type: 'setFlag', flag: 'ruprecht.told_forest' }], goto: 'forest_hill' },
        BACK(),
        BYE(),
      ],
    },
    forest_hill: {
      mood: 'worried',
      text: [{ text: 'Steine. Im Kreis, und in der Mitte einer mit Zeichen darauf. Mehr weiß ich nicht. Lesen kann ich sie nicht – aber die Zöllnerin an der Hohensteiner Straße, die liest alles, was nicht wegläuft.' }],
      options: [
        {
          text: 'Ich sehe mir die Steine an. Hast du Kohle zum Abreiben?',
          conditions: [{ quest: 'q_circle', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_circle' }, { type: 'giveItem', item: 'charcoal_stick' }],
          goto: 'circle_start',
        },
        BACK(),
        BYE(),
      ],
    },
    circle_start: {
      mood: 'worried',
      text: [{ text: 'Kohle habe ich, sogar jetzt. Hier, das weiche Stück, und ein Bogen Pergament vom letzten Lieferschein. Der Pfad beginnt hinter der Hütte und geht den Hügel hinauf. Fass die äußeren Steine nicht an. Ich weiß nicht, warum. Mein Vater hat das gesagt.' }],
      options: [BACK(), BYE()],
    },
    circle_oath: {
      mood: 'surprised',
      text: [{ text: '„Wer den Kreis hält, dem geht das Feuer nicht aus.“ … Lies das noch einmal. … Mein Vater hat jedes Frühjahr das Moos von den Steinen gebürstet. Ich nicht. Seit drei Jahren nicht. Und seit drei Jahren säuft mir der Meiler ab. Gib her. Das hängt ab heute über dem Kamin. Und nimm das – mein Vater hätte gewollt, dass der es bekommt, der es vorliest.' }],
      options: [BACK(), BYE()],
    },
    oath_ember: {
      mood: 'worried',
      text: [{ text: 'Für die da oben? … Mein Vater hat jedes Frühjahr Glut hinaufgetragen. Ich dachte, das sei Aberglaube. Hier. Tontopf, Asche drüber, nicht hineinpusten. Und sag ihr – sag ihr, das Knie ist schuld, nicht der Wille.' }],
      options: [BACK(), BYE()],
    },
    oath_cold: {
      mood: 'sad',
      text: [{ text: 'Glut? Aus dem Meiler? Der ist kalt, {player}. Erst muss er wieder brennen, dann kannst du Glut haben, so viel du tragen kannst.' }],
      options: [BACK(), BYE()],
    },
    delivery_offer: {
      text: [{ text: 'Der erste Sack ist fertig. Gute Kohle, klingt wie Glas. Thorgrim wartet seit Wochen, und mein Knie schafft den Weg ins Dorf nicht mit Last. Bring ihm den Sack in die Schmiede – er weiß, was er dir dafür schuldet.' }],
      options: [
        {
          text: 'Gib her, ich bringe ihn zur Schmiede.',
          conditions: [{ quest: 'q_delivery', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_delivery' }, { type: 'giveItem', item: 'charcoal_sack' }],
          goto: 'delivery_start',
        },
        BACK(),
        BYE(),
      ],
    },
    delivery_start: {
      text: [{ text: 'Trag ihn aufrecht, sonst zerbröselt die Hälfte. Und sag ihm, die nächste Fuhre kommt, wenn sie fertig ist, und keinen Tag früher.' }],
      options: [BACK(), BYE()],
    },
  },
};
