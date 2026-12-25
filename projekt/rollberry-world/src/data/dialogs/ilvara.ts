import type { DialogDef, DialogOption } from '../types';

/**
 * Ilvara – „die unter den Kronen“, Sprecherin des Südforsts (Version 2.12). Erscheint am Steinkreis, sobald jemand
 * den alten Vertrag wieder gelesen hat (gundula.translated). Auftrag q_oath „Was Hadmar versprach“: Feuer (Ruprechts
 * Glut), Wort (Aldrics Siegel) und Schrift (Gundulas Abschrift) zum Kreis bringen und den Vertrag erneuern – wie
 * er war (Ende renewed) oder mit einer neuen Grenze zugunsten des Waldes (Ende yielded).
 *
 * Seit 2.16: Nachricht vom zweiten Kreis jenseits des Passes (q_reply, ilvara.knows_second).
 *
 * Eigene Flags: ilvara.oath_done (Vertrag erneuert), ilvara.yielded (Hang zurückgegeben), ilvara.told_folk (von ihrem Volk erzählt),
 * ilvara.told_pass (vom Pass erzählt). Liest: met.ilvara, q_oath (Status/Stufen), q_coal, {player}.
 */

const BYE = (): DialogOption => ({ text: 'Ich gehe. Der Wald sei mit dir, Ilvara.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Sprechen wir von etwas anderem.', goto: 'hub' });
const HAS_ALL = [{ hasItem: 'ember_pot' }, { hasItem: 'council_seal' }, { hasItem: 'oath_copy' }];
const TAKE_ALL = [
  { type: 'takeItem' as const, item: 'ember_pot' },
  { type: 'takeItem' as const, item: 'council_seal' },
  { type: 'takeItem' as const, item: 'oath_copy' },
];

const hub = (): DialogOption[] => [
  {
    text: 'Was muss geschehen, damit der Vertrag wieder gilt?',
    conditions: [{ quest: 'q_oath', status: 'notStarted' }],
    goto: 'oath_offer',
  },
  {
    text: 'Was brauchst du noch einmal für den Vertrag?',
    conditions: [{ quest: 'q_oath', status: 'active' }, { quest: 'q_oath', stage: ['gather'] }],
    goto: 'oath_hint',
  },
  {
    text: 'Ich habe Feuer, Wort und Schrift. Erneuern wir den Vertrag.',
    conditions: [{ quest: 'q_oath', status: 'active' }, ...HAS_ALL],
    goto: 'oath_terms',
  },
  {
    text: 'Das Archiv von Hohenstein kennt einen zweiten Kreis.',
    conditions: [{ quest: 'q_reply', status: 'active' }, { flag: 'gundula.read_reply' }],
    effects: [{ type: 'setFlag', flag: 'ilvara.knows_second' }, { type: 'completeQuest', quest: 'q_reply', ending: 'default' }],
    goto: 'second_circle',
  },
  { text: 'Wer seid ihr – „die unter den Kronen“?', goto: 'folk' },
  { text: 'Was hat der Wald mit dem Pass zu tun?', goto: 'pass' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.ilvara',
  npc: 'ilvara',
  entries: [
    { when: [{ any: [{ notFlag: 'met.ilvara' }, { notVisited: 'dlg.ilvara.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'neutral',
      text: [
        {
          text: 'Du hast den Stein gelesen. Nach hundert Wintern liest ihn wieder jemand – und es ist keiner von denen, die ihn unterschrieben haben. Ich bin Ilvara. Ich spreche für die unter den Kronen, wenn es etwas zu sagen gibt. Lange gab es nichts zu sagen.',
        },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ flag: 'ilvara.yielded' }], mood: 'happy', text: 'Der Hang gehört wieder uns, und euer Feuer brennt ruhiger als seit Jahren. So sieht ein guter Handel aus, {player}: Beide Seiten wundern sich, warum sie ihn nicht früher geschlossen haben.' },
        { when: [{ quest: 'q_oath', status: 'completed' }], mood: 'happy', text: 'Der Kreis ist gehalten. Hörst du es? Die Wurzeln greifen wieder zu. Am Pass wird es bis zum Herbst still.' },
        { when: [{ quest: 'q_oath', status: 'active' }], text: 'Feuer, Wort und Schrift, {player}. Ich warte. Darin sind wir geübt.' },
        { text: 'Du kommst wieder. Menschen kommen selten zweimal an denselben Ort, ohne etwas zu wollen.' },
      ],
      options: hub(),
    },
    hub: {
      text: [{ text: 'Frag. Ich antworte, solange das Licht reicht.' }],
      options: hub(),
    },
    folk: {
      text: [
        {
          text: 'Ihr habt viele Namen für uns, und keiner stimmt ganz. Waldelfen. Moosleute. Die Stillen. Wir waren hier, bevor Hadmar seine erste Axt schärfte, und wir haben ihm gezeigt, wo er Bäume nehmen darf und wo nicht. Dafür hat er versprochen, die Steine sauber zu halten. Ein einfaches Versprechen. Vier Menschenalter hat es gehalten.',
        },
      ],
      options: [
        { text: 'Und dann?', once: true, effects: [{ type: 'setFlag', flag: 'ilvara.told_folk' }], goto: 'folk_then' },
        BACK(),
        BYE(),
      ],
    },
    folk_then: {
      mood: 'sad',
      text: [{ text: 'Dann kam ein Köhler mit einem schlimmen Knie, der den Hügel nicht mehr hinaufkam, und niemand im Dorf wusste mehr, warum sein Vater jedes Frühjahr hinaufgegangen war. So enden Verträge bei euch: nicht durch Bruch. Durch Vergessen.' }],
      options: [BACK(), BYE()],
    },
    pass: {
      mood: 'thinking',
      text: [
        {
          text: 'Ein Wald hält den Berg fest – mit Wurzeln, nicht mit Absicht. Seit der Kreis nicht mehr gehalten wird, halten wir nichts mehr, was auf eurer Seite der Steine liegt. Der Hang am Pass liegt auf eurer Seite. Das war keine Rache. Wir haben nur aufgehört, euch einen Gefallen zu tun, von dem ihr nichts wusstet.',
        },
      ],
      options: [
        { text: 'Dann ist der Erdrutsch am Pass eure Antwort?', once: true, effects: [{ type: 'setFlag', flag: 'ilvara.told_pass' }], goto: 'pass_answer' },
        BACK(),
        BYE(),
      ],
    },
    pass_answer: {
      text: [{ text: 'Er ist das, was geschieht, wenn niemand antwortet. Sag das der Frau am Schlagbaum. Sie zählt seit dem Frühjahr Wagen, die nicht kommen, und sucht den Grund in ihren Büchern.' }],
      options: [BACK(), BYE()],
    },
    second_circle: {
      mood: 'sad',
      text: [
        {
          text: 'Jenseits des Passes. Über den Stollen. … Ja. Dort stand der andere, bei unseren Geschwistern vom Berg. Wir haben seit drei Menschenaltern nichts von ihnen gehört. Wir dachten, sie schweigen. Wenn ihr Kreis eine Schafweide ist, dann schweigen sie nicht – dann wartet dort niemand mehr. Ihr habt eure Hälfte gehalten, {player}. Die andere liegt hinter dem Pass. Wenn die Straße frei ist und du sie gehst: Geh sie für uns mit.',
        },
      ],
      options: [BACK(), BYE()],
    },
    oath_offer: {
      mood: 'thinking',
      text: [
        {
          text: 'Was beim ersten Mal geschah. Drei Dinge müssen im Kreis liegen. Feuer von dem, der hier Feuer macht – Glut aus dem Meiler, nicht aus einem Herd. Das Wort von dem, der für das Dorf spricht – Hadmars Erbe trägt noch sein Siegel. Und die Schrift, sauber und lesbar, damit es diesmal niemand vergisst. Bring sie mir, und wir reden über die Bedingungen.',
        },
      ],
      options: [
        {
          text: 'Ich bringe dir Feuer, Wort und Schrift.',
          conditions: [{ quest: 'q_oath', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_oath' }],
          goto: 'oath_accept',
        },
        BACK(),
        BYE(),
      ],
    },
    oath_accept: {
      text: [{ text: 'Gut. Der Köhler wird sich fürchten, der Vorsteher wird zweifeln, und die Schreiberin wird Fragen stellen. Sag ihnen, was auf dem Stein steht. Es ist ihr Vertrag, nicht meiner.' }],
      options: [BACK(), BYE()],
    },
    oath_hint: {
      text: [{ text: 'Glut aus dem Meiler des Köhlers. Das Siegel von Hadmars Erben im Rathaus. Eine saubere Abschrift von der Frau am Schlagbaum. Mehr braucht es nicht – aber auch nicht weniger.' }],
      options: [BACK(), BYE()],
    },
    oath_terms: {
      mood: 'thinking',
      text: [
        {
          text: 'Alles da. Dann die Bedingungen. Wir können den Vertrag schließen, wie er war: bis zu den Steinen Feuer und Axt, dahinter der Wald. Oder ihr gebt etwas zurück – den Hang zwischen Kreis und Meiler, auf dem seit drei Jahren nichts mehr recht wachsen will. Der Köhler müsste sein Holz weiter nördlich schlagen. Dafür hielten wir auch, was jenseits des Passes liegt.',
        },
      ],
      options: [
        {
          text: 'Der Vertrag gilt, wie Hadmar ihn schloss.',
          conditions: [{ quest: 'q_oath', status: 'active' }, ...HAS_ALL],
          effects: [...TAKE_ALL, { type: 'setFlag', flag: 'ilvara.oath_done' }, { type: 'completeQuest', quest: 'q_oath', ending: 'renewed' }],
          goto: 'oath_renewed',
        },
        {
          text: 'Der Hang gehört wieder dem Wald.',
          conditions: [{ quest: 'q_oath', status: 'active' }, ...HAS_ALL],
          effects: [...TAKE_ALL, { type: 'setFlag', flag: 'ilvara.oath_done' }, { type: 'setFlag', flag: 'ilvara.yielded' }, { type: 'completeQuest', quest: 'q_oath', ending: 'yielded' }],
          goto: 'oath_yielded',
        },
        { text: 'Darüber muss ich nachdenken.', goto: 'hub' },
        BYE(),
      ],
    },
    oath_renewed: {
      mood: 'happy',
      text: [{ text: 'Dann stell die Glut in die Mitte. … So. Das Siegel auf das Blatt, das Blatt unter den Stein. Es gilt. Sag dem Köhler: jedes Frühjahr, mit der Bürste, nicht mit dem Messer. Und sag der Schreiberin, sie soll auf den Pass hören. Bis zum Herbst.' }],
      options: [BACK(), BYE()],
    },
    oath_yielded: {
      mood: 'surprised',
      text: [{ text: 'Das hat Hadmar nicht gewagt. … Stell die Glut in die Mitte. Das Siegel auf das Blatt, das Blatt unter den Stein. Es gilt – und es gilt weiter, als ihr gebeten habt. Nimm das. Wir schenken selten, aber wir vergessen nicht, wer zuerst gegeben hat.' }],
      options: [BACK(), BYE()],
    },
  },
};
